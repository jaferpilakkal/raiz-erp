// Routes (R7): a writer of `bus_route` and `bus_route_area`. Every write locks the bus before the route (decision 8).
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { stamp } from "@/lib/books/seen";
import type { Tx } from "@/lib/db/client";
import { bus, busRoute, busRouteArea } from "@/lib/db/schema";
import { routeChoices } from "@/lib/db/transport/routes";
import { routeInstitution } from "@/lib/db/transport/scope";
import type { AddRouteInput, RemoveRouteInput, SaveRouteInput } from "@/lib/validators/bus-routes";
import { done, fail, run, type BooksResult } from "@/lib/workflows/books/run";

const NOT_THERE = fail("not_found", "This route is not available to you.");
const STALE = fail("stale", "Someone else saved this since you opened it. Reload the page to see their changes.");
const NO_BUS = fail("no_bus", "That bus is not one this institution uses. Choose another.");
const NO_AREA = fail("no_area", "An area chosen is not in use here. Reload the page and choose again.");
const TAKEN = { bus_route_name_live: "A route with this name is there already." };
const may = (actor: AuthUser, institutionId: string) => authorize(actor, "transport.manage", { institutionId }).ok;

/** What the record showed behind the switch. */
export const routeStamp = (r: { name: string; busId: string; trip: number }, areaIds: string[]) =>
  stamp([r.name, r.busId, r.trip, [...areaIds].sort()]);

// in id order, so two saves that move routes between the same buses cannot deadlock
const lockBuses = (tx: Tx, ids: string[]) =>
  tx.select({ id: bus.id }).from(bus).where(inArray(bus.id, ids)).orderBy(asc(bus.id)).for("no key update");

/** Whether the bus and the areas can make a route here; an area the route has already stays, used or not. */
async function refusedChoice(tx: Tx, institutionId: string, busId: string, areaIds: string[], keep: string[] = []) {
  const { buses, areas } = await routeChoices(institutionId, keep, tx);
  if (!buses.some((b) => b.id === busId)) return NO_BUS;
  return areaIds.every((id) => areas.some((a) => a.id === id)) ? null : NO_AREA;
}

export async function addRoute(actor: AuthUser, input: AddRouteInput): Promise<BooksResult> {
  const { institutionId, busId, name, trip } = input;
  if (!may(actor, institutionId)) return NOT_THERE;
  return run(
    actor.id,
    "transport",
    async (tx) => {
      await lockBuses(tx, [busId]);
      const areaIds = [...new Set(input.areaIds)];
      const refused = await refusedChoice(tx, institutionId, busId, areaIds);
      if (refused) return refused;
      const [{ id }] = await tx
        .insert(busRoute)
        .values({ institutionId, busId, name, trip, addedBy: actor.id })
        .returning({ id: busRoute.id });
      await tx.insert(busRouteArea).values(areaIds.map((areaId) => ({ routeId: id, institutionId, areaId })));
      return done;
    },
    TAKEN,
  );
}

/** The route, locked after its bus and after `also`; null once removed, or moved to another bus while we waited. */
async function lockRoute(tx: Tx, routeId: string, also: string[] = []) {
  const live = and(eq(busRoute.id, routeId), isNull(busRoute.removedAt));
  const [before] = await tx.select({ busId: busRoute.busId }).from(busRoute).where(live);
  if (!before) return null;
  await lockBuses(tx, [before.busId, ...also]);
  const [now] = await tx.select().from(busRoute).where(live).for("no key update");
  return now?.busId === before.busId ? now : null;
}

export async function saveRoute(actor: AuthUser, input: SaveRouteInput): Promise<BooksResult> {
  const { routeId, busId, name, trip, seen } = input;
  const institutionId = await routeInstitution(routeId);
  if (!institutionId || !may(actor, institutionId)) return NOT_THERE;
  return run(
    actor.id,
    "transport",
    async (tx) => {
      const now = await lockRoute(tx, routeId, [busId]);
      if (!now) return STALE;
      const before = (
        await tx.select({ id: busRouteArea.areaId }).from(busRouteArea).where(eq(busRouteArea.routeId, routeId))
      ).map((r) => r.id);
      if (seen !== routeStamp(now, before)) return STALE;
      const areaIds = [...new Set(input.areaIds)];
      const refused = await refusedChoice(tx, institutionId, busId, areaIds, before);
      if (refused) return refused;
      await tx.update(busRoute).set({ name, busId, trip }).where(eq(busRoute.id, routeId));
      const gone = before.filter((id) => !areaIds.includes(id));
      if (gone.length)
        await tx.delete(busRouteArea).where(and(eq(busRouteArea.routeId, routeId), inArray(busRouteArea.areaId, gone)));
      const added = areaIds.filter((id) => !before.includes(id));
      if (added.length)
        await tx.insert(busRouteArea).values(added.map((areaId) => ({ routeId, institutionId, areaId })));
      return done;
    },
    TAKEN,
  );
}

export async function removeRoute(actor: AuthUser, { routeId }: RemoveRouteInput): Promise<BooksResult> {
  const institutionId = await routeInstitution(routeId);
  if (!institutionId || !may(actor, institutionId)) return NOT_THERE;
  return run(actor.id, "transport", async (tx) => {
    if (!(await lockRoute(tx, routeId))) return STALE;
    await tx.update(busRoute).set({ removedAt: new Date(), removedBy: actor.id }).where(eq(busRoute.id, routeId));
    return done;
  });
}
