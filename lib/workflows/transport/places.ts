// A child's place on a bus (R2, R3; stage 3, tasks 3.1 to 3.4). No fee moves here: the area does that. Lock order
// (decision 8): the enrolment, then the buses in id order; seats are counted and numbers given only under the bus's lock.
import { and, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { stamp } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { busPlace, busRoute, enrolment, student, transportNote } from "@/lib/db/schema";
import { busTrips, orderStamp } from "@/lib/db/transport/bus-list";
import { nextYearOf, transportChild, usesOn } from "@/lib/db/transport/child";
import {
  onTrip,
  placeOn,
  placesOf,
  placesOnBuses,
  routesFor,
  tripOrder,
  type BusPlace,
  type RouteChoice,
} from "@/lib/db/transport/places";
import { busInstitutionFor } from "@/lib/db/transport/scope";
import { renumbered, sortedByNumbers, startDay } from "@/lib/transport/places";
import type { OrderInput, PlaceInput, SavePlaceInput } from "@/lib/validators/transport-places";
import { formatDate } from "@/lib/format";
import { done, fail, run, type BooksResult, type Refusal } from "@/lib/workflows/books/run";
import { lockBuses, lockBusesOf, lockYears } from "./lock";
import { followNextYear } from "./next-year";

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
export const note = (
  tx: Tx,
  actor: { id: string },
  enrolmentIds: string[],
  summary: string,
  reason: string | null = null,
  follows = false,
) =>
  tx
    .insert(transportNote)
    .values(
      [...enrolmentIds].sort().map((enrolmentId) => ({ enrolmentId, summary, reason, follows, createdBy: actor.id })),
    );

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

/** The child, this year and the coming ones locked; null when it is not one the actor keeps transport for. */
async function lockedChild(tx: Tx, actor: AuthUser, enrolmentId: string) {
  const may = (institutionId: string) => authorize(actor, "transport.manage", { institutionId }).ok;
  return (await lockYears(tx, enrolmentId, may)) && transportChild(enrolmentId, tx);
}

const isFull = (r: RouteChoice) => r.taken >= r.seats;

/**
 * A route or a bus is not removed from under its riders. One who is leaving on a day to come cannot be moved, so when
 * only such are left it says when to try again; null while somebody can be moved.
 */
export async function onlyLeavers(tx: Tx, riders: BusPlace[], what: string): Promise<Refusal | null> {
  const ids = riders.map((r) => r.enrolmentId);
  const rows = await tx
    .select({ name: student.fullName, status: enrolment.status, on: enrolment.statusEffectiveDate })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .where(inArray(enrolment.id, ids));
  if (rows.some((r) => r.status === "approved" || r.status === "enrolled")) return null;
  const last = rows.sort((a, b) => b.on!.localeCompare(a.on!))[0]!;
  return fail("leaving", `${last.name} leaves on ${formatDate(last.on!)}. Remove ${what} after that day.`);
}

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
      const locked = await lockBusesOf(tx, [enrolmentId], [routeId]);
      const of = { institutionId: c.institutionId, areaId: c.areaId, from, to, except: enrolmentId };
      const route = (await routesFor(of, tx)).find((r) => r.id === routeId && locked.includes(r.busId));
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
        pinLat: c.pinLat,
        pinLng: c.pinLng,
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
      // a child leaving on a day to come still has a place, and nothing about it changes any more
      if (!was || (c.status !== "approved" && c.status !== "enrolled")) return STALE;
      const from = was.firstDay > day ? was.firstDay : day;
      const n = await nextYearOf(tx, c);
      const locked = await lockBusesOf(tx, [enrolmentId, ...(n ? [n.id] : [])], routeId ? [routeId] : []);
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
        const of = { institutionId: c.institutionId, areaId: was.areaId, from, to: was.lastDay, except: enrolmentId };
        const route = (await routesFor(of, tx)).find((r) => r.id === routeId && locked.includes(r.busId));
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
          pinLat: was.pinLat,
          pinLng: was.pinLng,
          // two routes of one trip share its order, so there the number stays
          position: sameTrip ? was.position : await nextPosition(tx, route.busId, route.trip),
          firstDay: from,
          lastDay: row!.lastDay,
          addedBy: actor.id,
        });
        const summary = `Moved from the ${was.routeName} route to the ${route.name} route`;
        await note(tx, actor, [enrolmentId], summary, reason);
        return (await followNextYear(tx, actor, c, { kind: "route", routeId }, { summary, reason })) ?? done;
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

/** The pick-up order of one trip, typed against each child on the bus's list (R6): both institutions' in one. */
export async function saveOrder(actor: AuthUser, { busId, trip, order, seen }: OrderInput): Promise<BooksResult> {
  return run(actor.id, "transport", async (tx) => {
    await lockBuses(tx, [busId]);
    if (!(await busInstitutionFor(actor, busId, tx))) return fail("not_found", "This bus is not available to you.");
    const day = today();
    const shown = (await busTrips(busId, day, tx)).find((t) => t.trip === trip)?.rows ?? [];
    const typed = new Map(Object.entries(order));
    if (seen !== orderStamp(shown) || typed.size !== shown.length || !shown.every((r) => typed.has(r.placeId)))
      return STALE;
    const was = new Map(shown.map((r) => [r.placeId, r.number]));
    await writeOrder(tx, sortedByNumbers(onTrip(await placesOnBuses([busId], tx), { busId, trip }), typed, was));
    const after = (await busTrips(busId, day, tx)).find((t) => t.trip === trip)!.rows;
    // in id order, as `note` takes its enrolments
    for (const r of [...after].sort((a, b) => (a.enrolmentId < b.enrolmentId ? -1 : 1))) {
      const was = shown.find((s) => s.placeId === r.placeId)!.number;
      if (was !== r.number) await note(tx, actor, [r.enrolmentId], `Pick-up order ${r.number}, before it was ${was}`);
    }
    return done;
  });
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
