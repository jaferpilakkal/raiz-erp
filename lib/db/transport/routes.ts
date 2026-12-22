// What R7 reads: an institution's routes, and what a route can be made of.
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db, type Db, type Tx } from "@/lib/db/client";
import { area, bus, busInstitution, busRoute, busRouteArea } from "@/lib/db/schema";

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
  return rows.map((r) => ({
    ...r,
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
