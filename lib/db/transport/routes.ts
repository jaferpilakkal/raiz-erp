// What R7 reads: an institution's routes, and what a route can be made of.
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db, type Db, type Tx } from "@/lib/db/client";
import { area, bus, busInstitution, busRoute, busRouteArea } from "@/lib/db/schema";
import { onTrip, placesOnBuses, seatCounts } from "./places";
import { today } from "@/lib/db/applications";
import { seatsTaken } from "@/lib/transport/places";

/** The routes that are not removed, by name, each with its bus and its areas. */
export async function routeList(institutionId: string) {
  const rows = await db()
    .select({
      id: busRoute.id,
      name: busRoute.name,
      trip: busRoute.trip,
      busId: busRoute.busId,
      busNumber: bus.number,
    })
    .from(busRoute)
    .innerJoin(bus, eq(bus.id, busRoute.busId))
    .where(and(eq(busRoute.institutionId, institutionId), isNull(busRoute.removedAt)))
    .orderBy(asc(sql`lower(${busRoute.name})`));
  const areas = rows.length
    ? await db()
        .select({ routeId: busRouteArea.routeId, id: area.id, name: area.name })
        .from(busRouteArea)
        .innerJoin(area, eq(area.id, busRouteArea.areaId))
        .where(
          inArray(
            busRouteArea.routeId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(area.name))
    : [];
  const seated = await seatCounts([...new Set(rows.map((r) => r.busId))]);
  return rows.map((r) => ({
    ...r,
    students: seated.route(r.id),
    areas: areas.filter((x) => x.routeId === r.id).map(({ id, name }) => ({ id, name })),
  }));
}
export type RouteRow = Awaited<ReturnType<typeof routeList>>[number];

/** The buses the institution uses and its areas in use; `keep` are a route's own areas, offered even when no longer used. */
export async function routeChoices(institutionId: string, keep: string[] = [], q: Db | Tx = db()) {
  const buses = await q
    .select({ id: bus.id, number: bus.number, plate: bus.plate })
    .from(busInstitution)
    .innerJoin(bus, and(eq(bus.id, busInstitution.busId), isNull(bus.removedAt)))
    .where(and(eq(busInstitution.institutionId, institutionId), isNull(busInstitution.endedAt)))
    .orderBy(asc(bus.number), asc(bus.plate));
  const areas = await q
    .select({ id: area.id, name: area.name })
    .from(area)
    .where(
      and(
        eq(area.institutionId, institutionId),
        or(eq(area.isActive, true), keep.length ? inArray(area.id, keep) : undefined),
      ),
    )
    .orderBy(asc(area.name));
  return { buses, areas };
}
export type RouteChoices = Awaited<ReturnType<typeof routeChoices>>;

/**
 * The trips a route's children would overfill, as "<bus id>:<trip>": there the record asks for a reason before it is
 * saved (gap 19). The save counts again under the buses' lock.
 */
export async function fullTripsFor(route: { id: string; busId: string; trip: number }, busIds: string[]) {
  const [all, seats] = await Promise.all([
    placesOnBuses([...new Set([...busIds, route.busId])]),
    db().select({ id: bus.id, seats: bus.seats }).from(bus).where(inArray(bus.id, busIds)),
  ]);
  const riders = all.filter((p) => p.routeId === route.id && p.lastDay >= today());
  if (!riders.length) return [];
  const to = riders.map((p) => p.lastDay).sort().at(-1)!; // prettier-ignore
  return seats.flatMap((b) =>
    [1, 2]
      .filter((trip) => b.id !== route.busId || trip !== route.trip)
      .filter((trip) => seatsTaken([...onTrip(all, { busId: b.id, trip }), ...riders], today(), to) > b.seats)
      .map((trip) => `${b.id}:${trip}`),
  );
}
