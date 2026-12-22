// A child's place on a bus (R2, R3; stage 3, tasks 3.1 to 3.4). No fee moves here: the area does that. Lock order
// (decision 8): the enrolment, then the buses in id order; seats are counted and numbers given only under the bus's lock.
import { and, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { stamp } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { busPlace, busRoute, enrolment, transportNote } from "@/lib/db/schema";
import { transportChild, usesOn } from "@/lib/db/transport/child";
import { placeOn, placesOf, routesFor, tripOrder, type BusPlace, type RouteChoice } from "@/lib/db/transport/places";
import { renumbered, startDay } from "@/lib/transport/places";
import type { PlaceInput, SavePlaceInput } from "@/lib/validators/transport-places";
import { done, fail, run, type BooksResult } from "@/lib/workflows/books/run";
import { lockBuses } from "./lock";

const NOT_THERE = fail("not_found", "This student is not available to you.");
const STALE = fail("stale", "Someone else saved this since you opened it. Reload the page to see their changes.");
const NO_ROUTE = fail("no_route", "That route does not cover the area. Choose another.");
const ONE_A_DAY = { bus_place_one: STALE.error.message };

/** What the record showed behind the switch: the place, the trip its route is on, and its number there. */
export const placeStamp = (p: Pick<BusPlace, "id" | "routeId" | "busId" | "trip">, number: number) =>
  stamp([p.id, p.routeId, p.busId, p.trip, number]);

/** The refusal of a full trip, answered with a reason (gap 19). */
export const full = (r: { busNumber: string; seats: number }, taken: number) =>
  fail("full", `${r.busNumber} is full: ${taken} of ${r.seats} seats are taken. Give a reason to go on.`);

/** In id order, as a document refresh locks enrolments: each row holds its enrolment through the foreign key. */
export const note = (tx: Tx, actor: AuthUser, enrolmentIds: string[], summary: string, reason: string | null = null) =>
  tx
    .insert(transportNote)
    .values([...enrolmentIds].sort().map((enrolmentId) => ({ enrolmentId, summary, reason, createdBy: actor.id })));

/** The number after the last one given on a trip; the bus is locked by the caller. */
export async function nextPosition(tx: Tx, busId: string, trip: number): Promise<number> {
  const [r] = await tx
    .select({ last: sql<number>`coalesce(max(${busPlace.position}), 0)::int` })
    .from(busPlace)
    .innerJoin(busRoute, eq(busRoute.id, busPlace.routeId))
    .where(and(eq(busRoute.busId, busId), eq(busRoute.trip, trip)));
  return r!.last + 1;
}

/** The enrolment's places end the day before `day`; one that had not begun is cancelled. */
export async function endPlaces(tx: Tx, enrolmentId: string, day: string, only?: string) {
  const live = and(
    eq(busPlace.enrolmentId, enrolmentId),
    isNull(busPlace.cancelledAt),
    only ? eq(busPlace.id, only) : undefined,
  );
  await tx
    .update(busPlace)
    .set({ cancelledAt: new Date() })
    .where(and(live, gte(busPlace.firstDay, day)));
  await tx
    .update(busPlace)
    .set({ lastDay: sql`${day}::date - 1` })
    .where(and(live, lt(busPlace.firstDay, day), or(isNull(busPlace.lastDay), gte(busPlace.lastDay, day))));
}

/** The child, their enrolment locked; null when it is not one the actor keeps transport for. */
async function lockedChild(tx: Tx, actor: AuthUser, enrolmentId: string) {
  const [e] = await tx
    .select({ institutionId: enrolment.institutionId })
    .from(enrolment)
    .where(eq(enrolment.id, enrolmentId))
    .for("no key update");
  if (!e || !authorize(actor, "transport.manage", { institutionId: e.institutionId }).ok) return null;
  return transportChild(enrolmentId, tx);
}

/** Locks the buses of these routes, then reads the choices: a route moved to another bus meanwhile is not one of them. */
async function choicesLocked(tx: Tx, routeIds: string[], of: Parameters<typeof routesFor>[0]) {
  const buses = await tx.select({ id: busRoute.busId }).from(busRoute).where(inArray(busRoute.id, routeIds));
  const locked = [...new Set(buses.map((b) => b.id))];
  await lockBuses(tx, locked);
  return (await routesFor(of, tx)).filter((r) => locked.includes(r.busId));
}

const isFull = (r: RouteChoice) => r.taken >= r.seats;

/** Place (R2): on a route that covers the child's area, last in the trip's order, from the first day the bus is theirs. */
export async function placeStudent(actor: AuthUser, input: PlaceInput): Promise<BooksResult> {
  const { enrolmentId, routeId, reason = null } = input;
  return run(
    actor.id,
    "transport",
    async (tx) => {
      const c = await lockedChild(tx, actor, enrolmentId);
      if (!c) return NOT_THERE;
      const day = today();
      const from = startDay(c.year, c.ticks, day);
      if (!usesOn(c, from) || from > c.endDate || !c.areaId)
        return fail("not_riding", "This student does not use transport now. Reload the page.");
      if (c.unbilled) return fail("not_billed", `${c.unbilled}. A student is placed once the bus is billed.`);
      if (placeOn(await placesOf([enrolmentId], tx), day))
        return fail("placed", "This student has a place already. Reload the page.");
      const to = c.until ?? c.endDate;
      const route = (
        await choicesLocked(tx, [routeId], {
          institutionId: c.institutionId,
          areaId: c.areaId,
          from,
          to,
          except: enrolmentId,
        })
      ).find((r) => r.id === routeId);
      if (!route) return NO_ROUTE;
      if (isFull(route) && !reason) return full(route, route.taken);
      await endPlaces(tx, enrolmentId, from); // one kept from before a withdrawal, or on a route removed since
      await tx.insert(busPlace).values({
        enrolmentId,
        institutionId: c.institutionId,
        academicYearId: c.academicYearId,
        routeId,
        areaId: c.areaId,
        pickupPoint: c.pickupPoint,
        position: await nextPosition(tx, route.busId, route.trip),
        firstDay: from,
        addedBy: actor.id,
      });
      await note(tx, actor, [enrolmentId], `Placed on the ${route.name} route`, reason);
      return done;
    },
    ONE_A_DAY,
  );
}

/** Behind the switch of R3's Transport: another route, another number in the order, or off the bus. */
export async function savePlace(actor: AuthUser, input: SavePlaceInput): Promise<BooksResult> {
  const { enrolmentId, routeId, number, reason = null, seen } = input;
  return run(
    actor.id,
    "transport",
    async (tx) => {
      const c = await lockedChild(tx, actor, enrolmentId);
      if (!c) return NOT_THERE;
      const day = today();
      const was = placeOn(await placesOf([enrolmentId], tx), day);
      if (!was) return STALE;
      const from = was.firstDay > day ? was.firstDay : day;
      const choices = await choicesLocked(tx, routeId ? [was.routeId, routeId] : [was.routeId], {
        institutionId: c.institutionId,
        areaId: was.areaId,
        from,
        to: was.lastDay,
        except: enrolmentId,
      });
      // read again now that the bus is locked: its order, and the route's bus, may have moved while we waited
      const now = placeOn(await placesOf([enrolmentId], tx), day);
      if (now?.id !== was.id || now.busId !== was.busId || now.trip !== was.trip) return STALE;
      const { trip, seated, at, number: old } = await tripOrder(was, day, tx);
      if (seen !== placeStamp(was, old)) return STALE;

      if (!routeId) {
        await endPlaces(tx, enrolmentId, day);
        await note(tx, actor, [enrolmentId], `Taken off the ${was.routeName} route`, reason);
        return done;
      }
      if (routeId !== was.routeId) {
        const route = choices.find((r) => r.id === routeId);
        if (!route) return NO_ROUTE;
        const sameTrip = route.busId === was.busId && route.trip === was.trip;
        if (!sameTrip && isFull(route) && !reason) return full(route, route.taken);
        const [row] = await tx.select().from(busPlace).where(eq(busPlace.id, was.id));
        await endPlaces(tx, enrolmentId, from, was.id);
        await tx.insert(busPlace).values({
          enrolmentId,
          institutionId: c.institutionId,
          academicYearId: c.academicYearId,
          routeId,
          areaId: was.areaId,
          pickupPoint: was.pickupPoint,
          // two routes of one trip share its order, so there the number stays
          position: sameTrip ? was.position : await nextPosition(tx, route.busId, route.trip),
          firstDay: from,
          lastDay: row!.lastDay,
          addedBy: actor.id,
        });
        await note(tx, actor, [enrolmentId], `Moved from the ${was.routeName} route to the ${route.name} route`, reason); // prettier-ignore
        return done;
      }
      if (number && number !== old) {
        if (number > seated.length)
          return fail("invalid", `The order has ${seated.length} students. Choose a number from 1 to ${seated.length}.`); // prettier-ignore
        await writeOrder(tx, renumbered(trip, was.id, number, at));
        await note(tx, actor, [enrolmentId], `Pick-up order ${number}, before it was ${old}`, reason);
      }
      return done;
    },
    ONE_A_DAY,
  );
}

/** Writes a trip's order, 1 upwards, only where it moved. */
export async function writeOrder(tx: Tx, order: Pick<BusPlace, "id" | "position">[]) {
  for (const [i, p] of order.entries())
    if (p.position !== i + 1)
      await tx
        .update(busPlace)
        .set({ position: i + 1 })
        .where(eq(busPlace.id, p.id));
}
