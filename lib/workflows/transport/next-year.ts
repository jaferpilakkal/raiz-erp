// Next year follows this year's change of area, point, route and stop (C1, DR-18; stage 3, task 4.9, gaps 9 and 10), in
// the same transaction: if next year cannot be saved, neither is this year. A skip never follows, nor does Add student.
// And at the approval of next year this year's place goes on by itself when nothing changed (stage 5, Y8, gap 20).
import { and, desc, eq, gt, inArray, isNull, lt } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { loadTransport } from "@/lib/db/fee-structure";
import { academicYear, area, busPlace, busRoute, enrolment, transportNote } from "@/lib/db/schema";
import { nextYearOf, transportChild, usesOn, type TransportChild } from "@/lib/db/transport/child";
import { placesOf, riddenOf, routesFor } from "@/lib/db/transport/places";
import { yearsOf } from "@/lib/db/years";
import { refreshDocuments } from "@/lib/documents/refresh";
import { billedMonths, bitsOf } from "@/lib/fees/terms";
import type { BusChange } from "@/lib/transport/change";
import { startDay } from "@/lib/transport/places";
import { yearBefore } from "@/lib/years";
import { recordPlanChange } from "@/lib/workflows/collection/fees";
import { setTransport } from "@/lib/workflows/collection/transport";
import { fail, type Refusal } from "@/lib/workflows/books/run";
import { lockBusesOf } from "./lock";
import { endPlaces, nextPosition, note } from "./places";

const NO_REASON = fail("reason_needed", "Give a reason: next year's fees change.");

/** What this year changed. `routeId` is the route chosen in the same save, if one was. */
export type Followed =
  | {
      kind: "area";
      areaId: string;
      areaName: string;
      pickupPoint: string | null;
      routeId: string | null;
      /** The area is as it was: a next year with another one keeps it. */
      pointOnly: boolean;
    }
  | { kind: "route"; routeId: string }
  | { kind: "stop" };

const look = () => ({ transportCheck: "next_year" as const, transportCheckOn: today() });

/** The child's place next year, moved to the new route or area; the buses are locked by the caller. */
async function followPlace(
  tx: Tx,
  actor: AuthUser,
  n: TransportChild,
  /** `pin`: next year's own, or for another route alone the one its place has. */
  to: {
    areaId: string;
    pickupPoint: string | null;
    routeId: string | null;
    pin: Pick<TransportChild, "pinLat" | "pinLng">;
  },
  why: string | null,
): Promise<{ look: boolean; changed: boolean }> {
  const [was] = await placesOf([n.id], tx);
  if (!was) return { look: false, changed: false }; // "Not assigned" stays so: next year's buses are given out later
  const from = was.firstDay > today() ? was.firstDay : today();
  const covering = await routesFor(
    { institutionId: n.institutionId, areaId: to.areaId, from, to: was.lastDay, except: n.id },
    tx,
  );
  const chosen = covering.find((r) => r.id === to.routeId);
  const own = covering.find((r) => r.id === was.routeId);
  const same = (r: typeof chosen) => r?.busId === was.busId && r.trip === was.trip;
  // nobody is put on a full trip unasked: without this year's reason next year keeps its own route
  const refused = !!chosen && !same(chosen) && chosen.taken >= chosen.seats && !why;
  const route = chosen && !refused ? chosen : own;
  const stays = route?.id === was.routeId && was.areaId === to.areaId && was.pickupPoint === to.pickupPoint;
  if (stays) return { look: refused, changed: false };
  await endPlaces(tx, n.id, from);
  if (route)
    await tx.insert(busPlace).values({
      enrolmentId: n.id,
      institutionId: n.institutionId,
      academicYearId: n.academicYearId,
      routeId: route.id,
      areaId: to.areaId,
      pickupPoint: to.pickupPoint,
      pinLat: to.pin.pinLat,
      pinLng: to.pin.pinLng,
      position: same(route) ? was.position : await nextPosition(tx, route.busId, route.trip),
      firstDay: from,
      addedBy: actor.id,
    });
  return { look: refused, changed: true };
}

/**
 * The same change in the child's next year. `summary` is this year's in words. At the other institution a stop follows,
 * and an area when it has a priced one of the same name; what cannot follow is left for its coordinator to look at.
 */
export async function followNextYear(
  tx: Tx,
  actor: AuthUser,
  c: TransportChild,
  what: Followed,
  o: { summary: string; reason: string | null },
): Promise<Refusal | undefined> {
  const n = await nextYearOf(tx, c);
  if (!n) return;
  const said = `As in ${c.yearLabel}: ${o.summary}`;
  const uses = usesOn(n, n.startDate);
  const here = n.institutionId === c.institutionId;

  const save = async (
    change: BusChange | null,
    facts: Partial<typeof enrolment.$inferInsert>,
    place?: () => Promise<{ look: boolean; changed: boolean }>,
  ): Promise<Refusal | undefined> => {
    const fees = change ? await setTransport(tx, n, n.year, change) : { moved: 0, summary: "" };
    if (fees.moved && !o.reason) return NO_REASON; // this year's own months may all be skipped
    if (Object.keys(facts).length) await tx.update(enrolment).set(facts).where(eq(enrolment.id, n.id));
    const moved = await place?.();
    if (moved?.look) await tx.update(enrolment).set(look()).where(eq(enrolment.id, n.id));
    if (fees.moved) await recordPlanChange(tx, actor.id, n, [said, fees.summary].filter(Boolean).join(" · "), o.reason);
    else if (Object.keys(facts).length) await refreshDocuments(tx, n.id);
    if (fees.moved || Object.keys(facts).length || moved?.changed) await note(tx, actor, [n.id], said, o.reason);
  };

  if (what.kind === "stop") {
    if (!uses) return;
    return save({ kind: "stop", last: null }, { transportOptIn: false, transportUntil: null }, async () => {
      await tx
        .update(busPlace)
        .set({ cancelledAt: new Date() })
        .where(and(eq(busPlace.enrolmentId, n.id), isNull(busPlace.cancelledAt)));
      return { look: false, changed: true };
    });
  }
  if (what.kind === "route") {
    if (!here || !uses || !n.areaId) return;
    const [covers] = await tx.select({ id: busRoute.id }).from(busRoute).where(and(eq(busRoute.id, what.routeId), isNull(busRoute.removedAt))); // prettier-ignore
    const [was] = await placesOf([n.id], tx);
    if (!covers || !was) return;
    const to = { areaId: was.areaId, pickupPoint: was.pickupPoint, routeId: what.routeId, pin: was };
    return save(null, {}, () => followPlace(tx, actor, n, to, o.reason));
  }

  // the area by its own id, at the other institution the one of the same name (ADR-048: each has its own list)
  const [own] = here
    ? [{ id: what.areaId }]
    : await tx
        .select({ id: area.id })
        .from(area)
        .where(and(eq(area.institutionId, n.institutionId), eq(area.name, what.areaName), eq(area.isActive, true)));
  if (what.pointOnly && own?.id !== n.areaId)
    return what.routeId ? followNextYear(tx, actor, c, { kind: "route", routeId: what.routeId }, o) : undefined;
  const price = own && uses ? await loadTransport(n.institutionId, n.academicYearId, own.id, tx) : null;
  const billed = own && n.lines.some((l) => l.areaId === own.id);
  if (!own || (uses && !price && !billed)) {
    await tx.update(enrolment).set(look()).where(eq(enrolment.id, n.id));
    await note(tx, actor, [n.id], `${said}. To look at: no priced area ${what.areaName} for this year`);
    return;
  }
  if (own.id === n.areaId && (!uses || what.pickupPoint === n.pickupPoint) && !what.routeId) return;
  if (!uses) return own.id === n.areaId ? undefined : save(null, { areaId: own.id });
  const first = bitsOf(billedMonths(n.year.termMonths))[0]!;
  const change = own.id === n.areaId ? null : ({ kind: "area", areaId: own.id, monthly: price?.monthly ?? 0, from: first } as const); // prettier-ignore
  const to = { areaId: own.id, pickupPoint: what.pickupPoint, routeId: here ? what.routeId : null, pin: n };
  const facts = change || what.pickupPoint !== n.pickupPoint ? { areaId: own.id, pickupPoint: what.pickupPoint } : {};
  return save(change, facts, () => followPlace(tx, actor, n, to, o.reason));
}

/**
 * The child's place before this one, held as a change of it holds it, so that an approval and a change see each other:
 * one still open, or completed by the night of its last day.
 */
async function holdYearBefore(tx: Tx, n: TransportChild) {
  const [before] = await tx
    .select({ id: enrolment.id })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(
      and(
        eq(enrolment.studentId, n.studentId),
        lt(academicYear.startDate, n.startDate),
        inArray(enrolment.status, ["approved", "enrolled", "completed"]),
      ),
    )
    .orderBy(desc(academicYear.startDate))
    .limit(1)
    .for("no key update", { of: enrolment });
  return before && transportChild(before.id, tx);
}

/**
 * At an approval: this year changed after the new form was sent, and the form answers otherwise. Transportation gets
 * "check next year's transport" (gap 9).
 */
export async function checkNextYear(tx: Tx, enrolmentId: string, sentAt: Date) {
  const n = (await transportChild(enrolmentId, tx))!;
  const c = await holdYearBefore(tx, n);
  if (!c) return;
  const [changed] = await tx
    .select({ id: transportNote.id })
    .from(transportNote)
    .where(
      and(eq(transportNote.enrolmentId, c.id), eq(transportNote.follows, true), gt(transportNote.createdAt, sentAt)),
    )
    .limit(1);
  if (!changed) return;
  const stopped = !c.uses || c.until !== null;
  const other = stopped
    ? n.uses
    : c.areaName !== n.areaName || (n.uses && (c.pickupPoint ?? "") !== (n.pickupPoint ?? ""));
  if (other) await tx.update(enrolment).set(look()).where(eq(enrolment.id, n.id));
}

/**
 * At an approval (stage 5, Y8, gap 20): a child who rides to the end of this year, from the area next year's place has too,
 * keeps the route and the place in its order from next year's first billed day, if the trip has a seat then. Whoever does
 * not is "Not assigned", for the coordinator to place. The caller has locked the child's places; the buses come last.
 */
export async function keepPlace(tx: Tx, actor: { id: string }, enrolmentId: string) {
  const n = (await transportChild(enrolmentId, tx))!;
  if (!n.uses || !n.areaId || n.unbilled) return;
  const c = await holdYearBefore(tx, n);
  if (!c?.uses || c.areaId !== n.areaId) return;
  // a year that is over counts while it is the one just before: a child back after a longer time starts anew
  if (c.status === "completed" && yearBefore(await yearsOf([n.institutionId], tx), n)?.id !== c.academicYearId) return;
  const last = async () => (await riddenOf([c.id], tx)).at(-1);
  const ridden = await last();
  if (!ridden) return;
  const locked = await lockBusesOf(tx, [c.id, n.id], []);
  const was = await last(); // read again under the lock: the order, and the route's bus, may have moved meanwhile
  if (!was || !locked.includes(was.busId) || was.lastDay !== c.endDate || was.areaId !== n.areaId) return;
  const from = startDay(n.year, n.ticks, today());
  const route = (
    await routesFor({ institutionId: n.institutionId, areaId: n.areaId, from, to: n.endDate, except: n.id }, tx)
  ).find((r) => r.id === was.routeId);
  if (!route || route.taken >= route.seats) return;
  await tx.insert(busPlace).values({
    enrolmentId: n.id,
    institutionId: n.institutionId,
    academicYearId: n.academicYearId,
    routeId: route.id,
    areaId: n.areaId,
    pickupPoint: n.pickupPoint,
    pinLat: n.pinLat,
    pinLng: n.pinLng,
    position: was.position,
    firstDay: from,
    addedBy: actor.id,
  });
  await note(tx, actor, [n.id], `Keeps the place on the ${route.name} route`);
}
