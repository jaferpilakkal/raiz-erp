// Places on the buses as every screen and every save of Transportation reads them (stage 3, decisions 4 and 5).
import { and, asc, eq, gte, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db, type Db, type Tx } from "@/lib/db/client";
import { today } from "@/lib/db/applications";
import { openingYears } from "@/lib/db/years";
import { academicYear, busPlace, busRoute, busRouteArea, bus, enrolment } from "@/lib/db/schema";
import { usesOn, type ChildMonths } from "@/lib/transport/months";
import { listDay, numberDay, seatedOn, seatsTaken, type Place } from "@/lib/transport/places";

// the place's own last day, the day transport stopped or the year's end, whichever comes first
const lastDay = sql<string>`least(coalesce(${busPlace.lastDay}, ${academicYear.endDate}), coalesce(${enrolment.transportUntil}, ${academicYear.endDate}))::text`;

const columns = {
  id: busPlace.id,
  enrolmentId: busPlace.enrolmentId,
  institutionId: busPlace.institutionId,
  routeId: busPlace.routeId,
  areaId: busPlace.areaId,
  pickupPoint: busPlace.pickupPoint,
  pinLat: busPlace.pinLat,
  pinLng: busPlace.pinLng,
  position: busPlace.position,
  firstDay: busPlace.firstDay,
  lastDay,
  routeName: busRoute.name,
  busId: busRoute.busId,
  busNumber: bus.number,
  trip: busRoute.trip,
};

// what makes a place count: not cancelled, on a live route, of a child who uses transport and has not left the school.
// A withdrawal dated ahead is not left until its day has passed (stage 4, gap 20); the place ends on that day itself.
const onItsRoute = and(eq(busRoute.id, busPlace.routeId), isNull(busRoute.removedAt));
const kept = and(
  isNull(busPlace.cancelledAt),
  eq(enrolment.transportOptIn, true),
  sql`${busPlace.firstDay} <= ${lastDay}::date`,
);
const counted = () =>
  and(
    kept,
    or(
      inArray(enrolment.status, ["approved", "enrolled"]),
      and(inArray(enrolment.status, ["withdrawn", "completed"]), gte(enrolment.statusEffectiveDate, today())),
    ),
  );

const places = (q: Db | Tx, where: SQL, which = counted()) =>
  q
    .select(columns)
    .from(busPlace)
    .innerJoin(busRoute, onItsRoute)
    .innerJoin(bus, eq(bus.id, busRoute.busId))
    .innerJoin(enrolment, eq(enrolment.id, busPlace.enrolmentId))
    .innerJoin(academicYear, eq(academicYear.id, busPlace.academicYearId))
    .where(and(where, which))
    .orderBy(asc(busPlace.firstDay), asc(busPlace.id));

/** The enrolments `placeOn` finds a place for on `day`, as a subquery: who is not among them is "Not assigned". */
export const placedFrom = (day: string) =>
  db()
    .select({ id: busPlace.enrolmentId })
    .from(busPlace)
    .innerJoin(busRoute, onItsRoute)
    .innerJoin(enrolment, eq(enrolment.id, busPlace.enrolmentId))
    .innerJoin(academicYear, eq(academicYear.id, busPlace.academicYearId))
    .where(and(counted(), gte(lastDay, day)));

/** Of every institution that uses these buses, on both trips, of all years. */
export const placesOnBuses = async (busIds: string[], q: Db | Tx = db()) =>
  busIds.length ? places(q, inArray(busRoute.busId, busIds)) : [];
export type BusPlace = Awaited<ReturnType<typeof placesOnBuses>>[number];

/** Of these enrolments, the earliest first. */
export const placesOf = async (enrolmentIds: string[], q: Db | Tx = db()) =>
  enrolmentIds.length ? places(q, inArray(busPlace.enrolmentId, enrolmentIds)) : [];

/**
 * Of these enrolments, whatever became of the year: `placesOf` lets go of one that is over the day after, and next year
 * still asks what the child rode in it (stage 5, Y8).
 */
export const riddenOf = async (enrolmentIds: string[], q: Db | Tx = db()) =>
  enrolmentIds.length ? places(q, inArray(busPlace.enrolmentId, enrolmentIds), kept) : [];

export const onTrip = <P extends { busId: string; trip: number }>(all: P[], t: { busId: string; trip: number }) =>
  all.filter((p) => p.busId === t.busId && p.trip === t.trip);

/** The place a page shows: that of the day, else the next to come; null for "Not assigned". */
export const placeOn = <P extends Place>(own: readonly P[], day: string): P | null =>
  own.find((p) => p.lastDay >= day) ?? null;

/**
 * The Bus line on a child's other pages (R0; T7, T12): the bus of today, else the one to come, as R3 shows it; null for
 * a child who does not use transport. Whether the child is at school is the caller's `status`: a withdrawal dated ahead
 * keeps its place until the day.
 */
export async function busLine(
  c: Pick<ChildMonths, "uses" | "until" | "status"> & { id: string },
  q: Db | Tx = db(),
): Promise<string | null> {
  const day = today();
  if (!usesOn(c, day)) return null;
  const place = placeOn(await places(q, eq(busPlace.enrolmentId, c.id), kept), day);
  if (!place) return "Not assigned";
  return `${place.busNumber}, ${place.routeName} route${place.trip === 2 ? ", second trip" : ""}`;
}

/** The day each institution's lists show now (gap 4), by institution. */
export async function listDays(
  institutionIds: string[] | null,
  day = today(),
  // inside a save its own transaction: one that holds a bus and asks the pool for a second connection can wait for ever
  q: Db | Tx = db(),
): Promise<(at: string) => string> {
  const days = new Map((await openingYears(institutionIds, day, q)).map((y) => [y.institutionId, listDay(y, day)]));
  return (at) => days.get(at) ?? day;
}

/** The order a place stands in: its trip's places, those seated on its day (`at`) and its number among them. */
export async function tripOrder(p: BusPlace, day = today(), q: Db | Tx = db()) {
  const trip = onTrip(await placesOnBuses([p.busId], q), p);
  const dayOf = await listDays([...new Set(trip.map((o) => o.institutionId))], day, q);
  const list = dayOf(p.institutionId);
  const own = numberDay(p, list);
  // a place read on a day of its own, one still to come, is read beside the other institution's of that day too
  const at = (o: BusPlace) => (own !== list || o.institutionId === p.institutionId ? own : dayOf(o.institutionId));
  const seated = seatedOn(trip, at);
  return { trip, seated, at, number: seated.findIndex((o) => o.id === p.id) + 1 };
}

/** How many children have a seat now on each trip of these buses, both institutions together, and on each route. */
export async function seatCounts(busIds: string[]) {
  const all = await placesOnBuses(busIds);
  const dayOf = await listDays([...new Set(all.map((p) => p.institutionId))]);
  const now = seatedOn(all, (p) => dayOf(p.institutionId));
  return {
    trip: (busId: string, trip: number) => onTrip(now, { busId, trip }).length,
    route: (routeId: string) => now.filter((p) => p.routeId === routeId).length,
  };
}

/**
 * The live routes of an institution that cover an area, each with the seats taken on its trip in a child's days;
 * `except` is the child, who does not take a seat from themselves.
 */
export async function routesFor(
  c: { institutionId: string; areaId: string; from: string; to: string; except: string },
  q: Db | Tx = db(),
) {
  const rows = await q
    .select({
      id: busRoute.id,
      name: busRoute.name,
      trip: busRoute.trip,
      busId: bus.id,
      busNumber: bus.number,
      seats: bus.seats,
    })
    .from(busRoute)
    .innerJoin(bus, and(eq(bus.id, busRoute.busId), isNull(bus.removedAt)))
    .innerJoin(busRouteArea, and(eq(busRouteArea.routeId, busRoute.id), eq(busRouteArea.areaId, c.areaId)))
    .where(and(eq(busRoute.institutionId, c.institutionId), isNull(busRoute.removedAt)))
    .orderBy(asc(sql`lower(${busRoute.name})`));
  const all = (await placesOnBuses([...new Set(rows.map((r) => r.busId))], q)).filter((p) => p.enrolmentId !== c.except); // prettier-ignore
  return rows.map((r) => ({ ...r, taken: seatsTaken(onTrip(all, r), c.from, c.to) }));
}
export type RouteChoice = Awaited<ReturnType<typeof routesFor>>[number];
