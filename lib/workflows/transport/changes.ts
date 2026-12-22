// The changes that move a family's transport fees (R3, R4; stage 3, tasks 4.3 to 4.5). One transaction: the fee lines
// (`setTransport`, their one writer), the enrolment's facts of the year, the place, the documents and the note.
// Lock order (decision 8): the child's enrolments by year, their plans in that order, then the buses in id order.
import { and, eq, isNull } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { loadTransport } from "@/lib/db/fee-structure";
import { area, busPlace, enrolment } from "@/lib/db/schema";
import { childStamp, transportChild, usesOn, type TransportChild } from "@/lib/db/transport/child";
import { placesOf, routesFor, type BusPlace } from "@/lib/db/transport/places";
import { refreshDocuments } from "@/lib/documents/refresh";
import { billedMonths, bitsOf, monthAt, monthOf } from "@/lib/fees/terms";
import { formatMonthName } from "@/lib/format";
import type { BusChange } from "@/lib/transport/change";
import type { AddInput, ChangeAreaInput, SkipInput, StopInput } from "@/lib/validators/transport-changes";
import { done, fail, run, type BooksResult } from "@/lib/workflows/books/run";
import { recordPlanChange } from "@/lib/workflows/collection/fees";
import { busLines, lockPlan, setTransport } from "@/lib/workflows/collection/transport";
import { lockBusesOf, lockYears } from "./lock";
import { followStart } from "./leaving";
import { followNextYear, nextYearOf, type Followed } from "./next-year";
import { endPlaces, full, nextPosition, note } from "./places";

const NOT_THERE = fail("not_found", "This student is not available to you.");
const NOT_RIDING = fail("not_riding", "This student does not use transport now. Reload the page.");
const NO_MONTH = fail("no_month", "That month cannot be changed any more. Reload the page.");
const NONE_LEFT = fail("none_left", "Leave at least one month on. For none at all, use Stop transport.");
const NO_PRICE = fail("no_price", "That area has no price for this school year. Set one in Masters first.");
const NO_ROUTE = fail("no_route", "That route does not cover the area. Choose another.");
const NO_REASON = fail("reason_needed", "Give a reason: the fees change.");
const MOVED = fail("fees_moved", "The transport fees changed since you opened this. Look at the new figure and save again."); // prettier-ignore
const STALE = fail("stale", "Someone else saved this since you opened it. Reload the page to see their changes.");
const ONE_A_DAY = {
  bus_place_one: "Someone else saved this since you opened it. Reload the page to see their changes.",
};

type Child = TransportChild & { now: string };

/** The first day of a billed month, or the year's own first day in its first month. */
const firstOf = (c: TransportChild, bit: number) => {
  const day = `${monthAt(bit, c.year.startDate)}-01`;
  return day > c.startDate ? day : c.startDate;
};
export const lastOf = (c: Pick<TransportChild, "year">, bit: number) => {
  const month = monthAt(bit, c.year.startDate);
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
};
const inWords = (c: TransportChild, bit: number) => formatMonthName(firstOf(c, bit));

/** The billed months a change may touch: this month and the coming ones, or only the coming ones (gap 2). */
export const openMonths = (c: Pick<TransportChild, "year">, now: string, coming = false) =>
  bitsOf(billedMonths(c.year.termMonths)).filter((b) => b >= monthOf(now, c.year.startDate) + (coming ? 1 : 0));

/**
 * The months Add student may give; null for a child who rides on. One whose stop is still to come may ride again after it,
 * so a family that thinks again need not wait for the last day.
 */
export function addMonths(c: TransportChild, now: string): number[] | null {
  const open = openMonths(c, now);
  if (!usesOn(c, now) || c.unbilled) return open;
  return c.until ? open.filter((b) => firstOf(c, b) > c.until!) : null;
}

/** "None, never rode" stays open until the child's first billed month is over (gaps 2 and 15). */
export const neverOpen = (c: Pick<TransportChild, "year" | "ticks">, now: string) =>
  !!c.ticks && monthOf(now, c.year.startDate) <= bitsOf(c.ticks)[0]!;

/** The child with this year and the coming ones locked, then their plans; null when it is not the actor's to change. */
async function openChild(tx: Tx, actor: AuthUser, enrolmentId: string): Promise<Child | null> {
  const may = (institutionId: string) => authorize(actor, "transport.manage", { institutionId }).ok;
  const plans = await lockYears(tx, enrolmentId, may);
  if (!plans) return null;
  for (const id of plans) await lockPlan(tx, id);
  const c = await transportChild(enrolmentId, tx);
  return c && { ...c, now: today() };
}

const live = (c: Child) => (c.status === "approved" || c.status === "enrolled") && c.now <= c.endDate;

type Move = {
  areaId: string;
  pickupPoint: string | null;
  from: string;
  routeId: string | null;
  reason: string | null;
  /** The buses the save holds. */
  locked: string[];
};

/**
 * The child's place from a day on: on `routeId`, or while that is null on the route they have, as long as it covers the
 * area; else "Not assigned". The days before keep the old bus, area and point (gap 3). The last day of a stop stays.
 */
async function movePlace(tx: Tx, actor: AuthUser, c: Child, m: Move) {
  const was: BusPlace | undefined = (await placesOf([c.id], tx)).find((p) => p.lastDay >= m.from);
  const routeId = m.routeId ?? was?.routeId;
  if (!routeId) return null;
  const to = (await transportChild(c.id, tx))!.until ?? c.endDate;
  const route = (
    await routesFor({ institutionId: c.institutionId, areaId: m.areaId, from: m.from, to, except: c.id }, tx)
  ).find((r) => r.id === routeId && m.locked.includes(r.busId));
  if (!route && m.routeId) return NO_ROUTE;
  const sameTrip = !!route && was?.busId === route.busId && was.trip === route.trip;
  if (route && !sameTrip && route.taken >= route.seats && !m.reason) return full(route, route.taken);
  await endPlaces(tx, c.id, m.from);
  if (!route) return null; // the old route does not cover the new area, and no other was chosen
  await tx.insert(busPlace).values({
    enrolmentId: c.id,
    institutionId: c.institutionId,
    academicYearId: c.academicYearId,
    routeId,
    areaId: m.areaId,
    pickupPoint: m.pickupPoint,
    position: sameTrip ? was!.position : await nextPosition(tx, route.busId, route.trip),
    firstDay: m.from,
    addedBy: actor.id,
  });
  return null;
}

/** The price of an area this year; a line the plan has already bills at its own (`transportChange`). */
async function priceOf(tx: Tx, c: Child, areaId: string) {
  const [own] = await tx
    .select({ isActive: area.isActive })
    .from(area)
    .where(and(eq(area.id, areaId), eq(area.institutionId, c.institutionId)));
  if (!own || (!own.isActive && areaId !== c.areaId)) return null;
  return (await loadTransport(c.institutionId, c.academicYearId, areaId, tx))?.monthly ?? null;
}

/** The end of every change: the fee lines as shown, the year's facts, then one version, note and refresh. */
async function finish(
  tx: Tx,
  actor: AuthUser,
  c: Child,
  change: BusChange | null,
  o: {
    /** The difference the coordinator was shown. */
    shown: number;
    reason: string | null;
    facts: Partial<typeof enrolment.$inferInsert>;
    /** The route chosen in the same save. */
    routeId?: string | null;
    /** The place, after the facts and before the documents; it gets the buses the save holds. */
    then?: (locked: string[]) => Promise<ReturnType<typeof fail> | null>;
    summary: string;
    /** What next year takes over (gap 9). */
    next?: Followed;
  },
): Promise<BooksResult> {
  const fees = change ? await setTransport(tx, c, c.year, change) : { moved: 0, difference: 0, summary: "" };
  if (fees.difference !== o.shown) return MOVED;
  if (fees.moved && !o.reason) return NO_REASON;
  // a skip moves none of the year's facts
  if (Object.keys(o.facts).length) await tx.update(enrolment).set(o.facts).where(eq(enrolment.id, c.id));
  const n = o.next && (await nextYearOf(tx, c));
  const refused = await o.then?.(await lockBusesOf(tx, [c.id, ...(n ? [n.id] : [])], o.routeId ? [o.routeId] : []));
  if (refused) return refused;
  if (fees.moved)
    await recordPlanChange(tx, actor.id, c, [o.summary, fees.summary].filter(Boolean).join(" · "), o.reason);
  else await refreshDocuments(tx, c.id);
  await note(tx, actor, [c.id], o.summary, o.reason, !!o.next);
  return (o.next && (await followNextYear(tx, actor, c, o.next, o))) || done;
}

/** Change area (R3): from a month on, with the new route in the same save; the same area may get a new pick-up point. */
export async function changeArea(actor: AuthUser, input: ChangeAreaInput): Promise<BooksResult> {
  const { enrolmentId, areaId, pickupPoint, from, routeId, reason = null, shown } = input;
  return run(
    actor.id,
    "transport",
    async (tx) => {
      const c = await openChild(tx, actor, enrolmentId);
      if (!c) return NOT_THERE;
      if (input.seen !== childStamp(c)) return STALE;
      if (!live(c) || !usesOn(c, c.now) || c.unbilled) return NOT_RIDING;
      const open = openMonths(c, c.now).filter((b) => !c.until || firstOf(c, b) <= c.until);
      if (!open.includes(from)) return NO_MONTH;
      const same = areaId === c.areaId;
      const price = await priceOf(tx, c, areaId);
      // the present area stays on its own line, with or without a price in Masters today
      if (price === null && !(same && c.lines.some((l) => l.areaId === areaId))) return NO_PRICE;
      // the present area may begin only later, on a change saved before: chosen from an earlier month it moves fees too
      const sooner = c.lines.some((l) => l.areaId !== areaId && bitsOf(l.monthMask).some((b) => b >= from));
      const [to] = await tx.select({ name: area.name }).from(area).where(eq(area.id, areaId));
      const day = [firstOf(c, from), c.now].sort().at(-1)!;
      const was = (await placesOf([c.id], tx)).find((p) => p.lastDay >= day);
      return finish(
        tx,
        actor,
        c,
        { kind: "area", areaId, monthly: price ?? 0, from },
        {
          shown,
          reason,
          facts: { areaId, pickupPoint, transportCheck: null, transportCheckOn: null },
          routeId,
          then: (locked) => movePlace(tx, actor, c, { areaId, pickupPoint, from: day, routeId, reason, locked }),
          next: {
            kind: "area",
            areaId,
            areaName: to!.name,
            pickupPoint,
            // the window posts the present route as well: only another one is news to next year (gap 10)
            routeId: routeId === was?.routeId ? null : routeId,
            pointOnly: same,
          },
          summary:
            same && !sooner
              ? `New pick-up and drop point from ${inWords(c, from)}`
              : `Area changed ${same ? "" : `from ${c.areaName} `}to ${to!.name} from ${inWords(c, from)}`,
        },
      );
    },
    ONE_A_DAY,
  );
}

/** Stop transport (R3): the last month ridden, or none at all when the child never rode (gap 15). */
export async function stopTransport(actor: AuthUser, input: StopInput): Promise<BooksResult> {
  const { enrolmentId, last, reason, shown } = input;
  return run(actor.id, "transport", async (tx) => {
    const c = await openChild(tx, actor, enrolmentId);
    if (!c) return NOT_THERE;
    if (input.seen !== childStamp(c)) return STALE;
    if (!live(c) || !usesOn(c, c.now) || c.unbilled) return NOT_RIDING;
    if (last === null) {
      if (!neverOpen(c, c.now)) return NO_MONTH;
      return finish(
        tx,
        actor,
        c,
        { kind: "stop", last: null },
        {
          shown,
          reason,
          facts: { transportOptIn: false, transportUntil: null, transportCheck: null, transportCheckOn: null },
          then: async () => {
            await tx
              .update(busPlace)
              .set({ cancelledAt: new Date() })
              .where(and(eq(busPlace.enrolmentId, c.id), isNull(busPlace.cancelledAt)));
            return null;
          },
          next: { kind: "stop" },
          summary: "Transport stopped: never rode",
        },
      );
    }
    const until = lastOf(c, last);
    // before the end the child has now, and with a billed month still to come after it
    const stops = openMonths(c, c.now)
      .slice(0, -1)
      .filter((b) => !c.until || lastOf(c, b) < c.until);
    if (!stops.includes(last)) return NO_MONTH;
    return finish(
      tx,
      actor,
      c,
      { kind: "stop", last },
      {
        shown,
        reason,
        facts: { transportUntil: until },
        then: async () => {
          await endPlaces(tx, c.id, new Date(Date.parse(until) + 86_400_000).toISOString().slice(0, 10));
          return null;
        },
        next: { kind: "stop" },
        summary: `Transport stopped after ${inWords(c, last)}`,
      },
    );
  });
}

/** Skip months (R3): only coming ones, off or back on; the child keeps the seat and the number. */
export async function skipMonths(actor: AuthUser, input: SkipInput): Promise<BooksResult> {
  const { enrolmentId, months, reason, shown } = input;
  return run(actor.id, "transport", async (tx) => {
    const c = await openChild(tx, actor, enrolmentId);
    if (!c) return NOT_THERE;
    if (input.seen !== childStamp(c)) return STALE;
    if (!live(c) || !usesOn(c, c.now) || c.unbilled || !c.areaId) return NOT_RIDING;
    const open = openMonths(c, c.now, true).filter((b) => !c.until || lastOf(c, b) <= c.until);
    const mask = open.reduce((m, b) => m | (1 << b), 0);
    if (!open.length || months & ~mask) return NO_MONTH;
    const [off, on] = [c.ticks & mask & ~months, months & ~c.ticks];
    if (!off && !on) return fail("no_change", "No month was changed.");
    const monthly = await priceOf(tx, c, c.areaId);
    const lines = await busLines(tx, c.feePlanId);
    // a month put back goes to the line it was skipped from; one never billed needs the present area's price
    const known = lines.reduce((mask, l) => mask | l.skippedMask, 0);
    if (on & ~known && monthly === null && !lines.some((l) => l.areaId === c.areaId)) return NO_PRICE;
    // the months after a stop are not this window's: they keep what they have
    const ticks = months | (c.ticks & ~mask);
    // billed in no month they would count as never billed, and no month could be put back
    if (!ticks) return NONE_LEFT;
    const names = (bits: number) =>
      bitsOf(bits)
        .map((b) => inWords(c, b))
        .join(", ");
    return finish(
      tx,
      actor,
      c,
      { kind: "months", areaId: c.areaId, monthly: monthly ?? 0, from: open[0]!, ticks },
      {
        shown,
        reason,
        facts: {},
        then: async () => {
          // a month before the first one is ridden again: a place not begun starts with it. One taken off keeps the seat
          if (on && bitsOf(on)[0]! < bitsOf(c.ticks)[0]!) await followStart(tx, c.id, c.ticks, c.now);
          return null;
        },
        summary: [off && `Skips ${names(off)}`, on && `Rides again in ${names(on)}`].filter(Boolean).join(". "),
      },
    );
  });
}

/** Add student (R4): a child of the year who does not ride, or is not billed for it, from this month on at the earliest. */
export async function addToTransport(actor: AuthUser, input: AddInput): Promise<BooksResult> {
  const { enrolmentId, areaId, pickupPoint, months, routeId, reason, shown } = input;
  return run(
    actor.id,
    "transport",
    async (tx) => {
      const c = await openChild(tx, actor, enrolmentId);
      if (!c) return NOT_THERE;
      if (input.seen !== childStamp(c)) return STALE;
      if (!live(c)) return fail("not_here", "This student is not at the school this year.");
      const open = addMonths(c, c.now);
      if (!open) return fail("rides", "This student uses transport already. Open their page to change it.");
      const mask = open.reduce((m, b) => m | (1 << b), 0);
      if (!months) return fail("no_month", "Choose at least one month.");
      if (months & ~mask) return NO_MONTH;
      const monthly = await priceOf(tx, c, areaId);
      if (monthly === null) return NO_PRICE;
      const ridden = bitsOf(months);
      const until = ridden.at(-1)! < bitsOf(billedMonths(c.year.termMonths)).at(-1)! ? lastOf(c, ridden.at(-1)!) : null;
      const day = [firstOf(c, ridden[0]!), c.now].sort().at(-1)!;
      return finish(
        tx,
        actor,
        c,
        { kind: "add", areaId, monthly, ticks: months },
        {
          shown,
          reason,
          facts: {
            transportOptIn: true,
            areaId,
            pickupPoint,
            transportUntil: until,
            transportCheck: null,
            transportCheckOn: null,
          },
          routeId,
          then: async (locked) => {
            if (routeId) return movePlace(tx, actor, c, { areaId, pickupPoint, from: day, routeId, reason, locked });
            await endPlaces(tx, c.id, day);
            return null;
          },
          summary: `Added to transport from ${inWords(c, ridden[0]!)}`,
        },
      );
    },
    ONE_A_DAY,
  );
}
