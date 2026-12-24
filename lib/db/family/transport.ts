// The parent's Transport (P7): the child's bus, the map during its trips, what was asked, and what may be asked. Only
// the child's own facts leave here: never another child, the crew, the bus's phone or its other stops. The caller has
// taken the year from the family's scope.
import { and, desc, eq, isNull } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { keptYear, keptYearColumns } from "@/lib/db/fee-plan";
import { bus, enrolment, feePlan, institution, transportRequest } from "@/lib/db/schema";
import { busLinesOf, pricedAreas } from "@/lib/db/transport/changes";
import { nextYearOf, transportChild, type TransportChild } from "@/lib/db/transport/child";
import { placeOn, placesOf } from "@/lib/db/transport/places";
import { lastPosition } from "@/lib/db/transport/positions";
import { billedMonths, bitsOf, EVERY_MONTH, monthName, monthOf } from "@/lib/fees/terms";
import { formatClock, formatMoney, formatMonthName } from "@/lib/format";
import { transportChange } from "@/lib/transport/change";
import { addMonths, firstOf, monthWords, usesOn } from "@/lib/transport/months";
import { ridesOn } from "@/lib/transport/places";
import { phoneState, tripAt } from "@/lib/transport/positions";
import { requestChange, type RequestKind } from "@/lib/transport/request";
import type { Mark } from "@/components/transport/Map";
import type { FamilyYear } from "./children";

/** A request can still be made: `askTransport`'s and `placePin`'s own test. */
const isOpen = (c: TransportChild, day: string) =>
  (c.status === "approved" || c.status === "enrolled") && day <= c.endDate;

/** "6:15" */
const clock = (time: string) => time.slice(0, 5).replace(/^0/, "");
const trips = (b: Record<"morningFrom" | "morningTo" | "afternoonFrom" | "afternoonTo", string | null>) =>
  [
    [b.morningFrom, b.morningTo],
    [b.afternoonFrom, b.afternoonTo],
  ].flatMap(([from, to]) => (from && to ? [`from ${clock(from)} to ${clock(to)}`] : []));

/**
 * The map under the bus (gap 11): null without a seat on a bus today or once the child has left. A position is read only
 * inside the bus's own trip times, and sent only when it is at most five minutes old.
 */
async function mapOf(busId: string, school: Mark | null, now: Date) {
  const [b] = await db()
    .select({
      number: bus.number,
      morningFrom: bus.morningFrom,
      morningTo: bus.morningTo,
      afternoonFrom: bus.afternoonFrom,
      afternoonTo: bus.afternoonTo,
    })
    .from(bus)
    .where(eq(bus.id, busId));
  const times = trips(b!);
  const hours = times.length
    ? `The map works ${times.join(" and ")}.`
    : "The school has not set the times of this bus yet.";
  if (!tripAt(b!, formatClock(now))) return { hours, live: null };
  const last = await lastPosition(busId);
  const heard = last && phoneState(true, last.at, now).heard ? last : null;
  return {
    hours,
    live: {
      school,
      bus: heard && { lat: heard.lat, lng: heard.lng, label: b!.number },
      said: heard ? `${b!.number} at ${formatClock(heard.at)}.` : "No position right now.",
    },
  };
}

/** What a request asked for, in the child's months. */
function asked(r: { kind: RequestKind; months: number }, year: Parameters<typeof monthWords>[1]) {
  const months = monthWords(r.months, year);
  if (r.kind === "skip") return `Skip ${months}`;
  return r.kind === "stop" ? `Stop transport: ${months}` : `Start transport: ${months}`;
}

export async function familyTransport(card: FamilyYear, now = new Date()) {
  const day = today(now);
  const [[at], child, requests, [waiting]] = await Promise.all([
    db()
      .select({ lat: institution.mapLat, lng: institution.mapLng })
      .from(institution)
      .where(eq(institution.id, card.institutionId)),
    transportChild(card.enrolmentId),
    db()
      .select({
        id: transportRequest.id,
        kind: transportRequest.kind,
        months: transportRequest.months,
        note: transportRequest.note,
        askedAt: transportRequest.askedAt,
        outcome: transportRequest.outcome,
        reason: transportRequest.answerReason,
        ...keptYearColumns,
      })
      .from(transportRequest)
      .innerJoin(enrolment, eq(enrolment.id, transportRequest.enrolmentId))
      .innerJoin(feePlan, eq(feePlan.id, enrolment.feePlanId))
      .where(eq(transportRequest.enrolmentId, card.enrolmentId))
      .orderBy(desc(transportRequest.askedAt), desc(transportRequest.id)),
    // one waits for each child, whichever year it is for (stage 3, gap 16)
    db()
      .select({ id: transportRequest.id })
      .from(transportRequest)
      .innerJoin(enrolment, eq(enrolment.id, transportRequest.enrolmentId))
      .where(and(eq(enrolment.studentId, card.studentId), isNull(transportRequest.outcome)))
      .limit(1),
  ]);
  const school = at?.lat != null && at.lng != null ? { lat: at.lat, lng: at.lng, label: "School" } : null;
  // at school until the leaving day has passed (gap 20), whatever the status says already
  const rides = !!child && !card.waits && usesOn(card.live ? { ...child, status: "enrolled" } : child, day);
  const places = rides ? await placesOf([card.enrolmentId]) : [];
  const place = placeOn(places, day);
  const [plate] = place ? await db().select({ plate: bus.plate }).from(bus).where(eq(bus.id, place.busId)) : [];
  // a month the bus does not come for them (skipped, or not billed): they are not on it, so no map
  const comes = card.live && !!child && ridesOn(child.year, child.ticks, day);
  const seat = comes && places.find((p) => p.firstDay <= day && day <= p.lastDay);
  const open = !!child && isOpen(child, day);
  return {
    rides,
    /** Null while the child is on no bus, or has no place on one yet. */
    bus: place && {
      number: place.busNumber,
      plate: plate!.plate,
      route: place.trip === 2 ? `${place.routeName}, second trip` : place.routeName,
    },
    point: (place ? place.pickupPoint : child?.pickupPoint) ?? null,
    // here a month the bus does not run breaks a run, as P7 draws it
    months:
      rides && child!.ticks ? monthWords(child!.ticks, { ...child!.year, termMonths: [EVERY_MONTH, 0, 0] }) : null,
    pin:
      child && child.pinLat !== null && child.pinLng !== null
        ? { lat: child.pinLat, lng: child.pinLng, verified: child.pinVerifiedAt !== null }
        : null,
    /** The pin is for a child who rides, or who has asked to. */
    canPin: open && (rides || requests.some((r) => r.kind === "start" && !r.outcome)),
    canAsk: open && !waiting && kindsOf(child!, day).length > 0,
    waiting: !!waiting,
    school,
    map: seat ? await mapOf(seat.busId, school, now) : null,
    requests: requests.map(({ monthsFrom, termMonths, ...r }) => ({
      ...r,
      what: asked(r, keptYear({ monthsFrom, termMonths })),
    })),
  };
}

const maskOf = (bits: number[]) => bits.reduce((m, b) => m | (1 << b), 0);

/** The months "Start" may begin in: each with every open month from it on. */
function startsFrom(c: TransportChild, day: string) {
  const open = addMonths(c, day) ?? [];
  return open.map((b, i) => ({ months: maskOf(open.slice(i)), label: formatMonthName(firstOf(c, b)), never: false }));
}

/** The months that can be skipped: the coming ones the child rides in. */
function skippable(c: TransportChild, day: string) {
  const change = requestChange({ kind: "skip", months: c.ticks, areaId: null }, c, day);
  return change && bitsOf(c.ticks).length > 1 ? bitsOf(change.months) : [];
}

/** The last months "Stop" may name, each with what comes off: those `askTransport` takes and Accept can still make. */
function stopsAfter(c: TransportChild, day: string) {
  const billed = bitsOf(billedMonths(c.year.termMonths));
  const [cur, ridden] = [monthOf(day, c.year.startDate), bitsOf(c.ticks)[0]];
  return billed.flatMap((first, i) => {
    const months = maskOf(billed.slice(i));
    const change = requestChange({ kind: "stop", months, areaId: null }, c, day);
    if (change?.kind !== "stop") return [];
    // "never rode" is said once, from the first month the child is billed
    if (change.last === null) return first === ridden ? [{ months, label: "None, never rode", never: true }] : [];
    if (first <= cur || change.last !== billed[i - 1]) return [];
    return [{ months, label: formatMonthName(firstOf(c, change.last)), never: false }];
  });
}

/** What can be asked today (P7): skip or stop for a child who rides, start for one who does not or whose ride ends. */
function kindsOf(c: TransportChild, day: string): RequestKind[] {
  const rides = usesOn(c, day) && !c.unbilled;
  return [
    ...(rides && stopsAfter(c, day).length ? (["stop"] as const) : []),
    ...(rides && skippable(c, day).length ? (["skip"] as const) : []),
    ...(startsFrom(c, day).length ? (["start"] as const) : []),
  ];
}

export type Choice = { kind?: string; months?: string; month?: string[]; areaId?: string };

/** "If the school accepts, January’s AED 330 comes off your fees." */
function feeSentence(difference: number, months: number, year: Parameters<typeof monthWords>[1]) {
  if (!difference) return "If the school accepts, your fees do not change.";
  const words = monthWords(months, year);
  const amount = formatMoney(Math.abs(difference));
  const does = difference > 0 ? "is added to your fees" : "comes off your fees";
  const one = bitsOf(months).length === 1;
  return one
    ? `If the school accepts, ${words}’s ${amount} ${does}.`
    : `If the school accepts, ${amount} ${does}: ${words}.`;
}

/**
 * The window "Ask for a change": what can be chosen, what is chosen (from the URL, else the first) and what it does to
 * the fees, by the functions the coordinator's Accept uses (`requestChange`, `transportChange`), so both say the same.
 * Null when nothing can be asked.
 */
export async function askWindow(card: FamilyYear, choice: Choice, now = new Date()) {
  const day = today(now);
  const c = await transportChild(card.enrolmentId);
  if (!c || !isOpen(c, day)) return null;
  const kinds = kindsOf(c, day);
  // skipping is what the window opens on, as P7 draws it: the smaller of the two
  const kind = kinds.find((k) => k === choice.kind) ?? kinds.find((k) => k === "skip") ?? kinds[0];
  if (!kind) return null;
  const lines = await busLinesOf(c.feePlanId);
  const effect = (months: number, areaId: string | null, monthly: number) => {
    const change = requestChange({ kind, months, areaId }, c, day, monthly)!;
    return feeSentence(transportChange(c.year, lines, change.bus).difference, change.months, c.year);
  };

  if (kind === "skip") {
    const open = skippable(c, day);
    const chosen = open.filter((b) => choice.month?.includes(String(b)));
    const months = maskOf(chosen);
    const sentence = !months
      ? "Choose a month to see what changes in your fees."
      : c.ticks & ~months
        ? effect(months, null, 0)
        : "Leave at least one month on. For none at all, choose Stop.";
    const chips = open.map((b) => ({ bit: b, name: monthName(b, c.year.startDate, true), on: chosen.includes(b) }));
    return { kinds, kind, chips, sentence };
  }
  const options = kind === "stop" ? stopsAfter(c, day) : startsFrom(c, day);
  // "never rode" is chosen on purpose, never by opening the window
  const months = (options.find((o) => String(o.months) === choice.months) ?? options.find((o) => !o.never) ?? options[0]!).months; // prettier-ignore
  if (kind === "stop") {
    // the coordinator's Stop takes an approved next year's transport with it (`followNextYear`), so the family is told
    const next = await nextYearOf(db(), c);
    const too = next && usesOn(next, next.startDate) ? " Next year’s transport stops too." : "";
    return { kinds, kind, options, months, sentence: effect(months, null, 0) + too };
  }

  // the areas and prices `askTransport` takes; a line the plan billed before is billed at its old price again
  const areas = (await pricedAreas(c)).flatMap(
    (a) =>
    a.monthly === null
      ? []
      : [{ id: a.id, name: a.name, monthly: a.monthly, price: lines.find((l) => l.areaId === a.id)?.amount ?? a.monthly }], // prettier-ignore
  );
  const area = areas.find((a) => a.id === (choice.areaId ?? c.areaId));
  return {
    kinds,
    kind,
    options,
    months,
    areas: areas.map((a) => ({ id: a.id, label: `${a.name}, ${formatMoney(a.price)} a month` })),
    areaId: area?.id ?? "",
    point: c.pickupPoint,
    sentence: area ? effect(months, area.id, area.monthly) : "Choose an area to see what is added to your fees.",
  };
}
export type AskWindow = NonNullable<Awaited<ReturnType<typeof askWindow>>>;
