import { and, asc, eq, gt, inArray } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { academicYear, bus, busPlace, busRoute, enrolment } from "@/lib/db/schema";

/** In id order, so two saves over the same buses cannot deadlock (decision 8). */
export const lockBuses = (tx: Tx, ids: string[]) =>
  tx.select({ id: bus.id }).from(bus).where(inArray(bus.id, ids)).orderBy(asc(bus.id)).for("no key update");

/**
 * Locks at once every bus a change of these enrolments can touch: those of all their places, and of the routes chosen.
 * Returns the buses locked: a route that moved to another one meanwhile is not to be used.
 */
export async function lockBusesOf(tx: Tx, enrolmentIds: string[], routeIds: string[]): Promise<string[]> {
  const held = await tx
    .selectDistinct({ id: busRoute.busId })
    .from(busRoute)
    .innerJoin(busPlace, eq(busPlace.routeId, busRoute.id))
    .where(inArray(busPlace.enrolmentId, enrolmentIds));
  const chosen = routeIds.length
    ? await tx.select({ id: busRoute.busId }).from(busRoute).where(inArray(busRoute.id, routeIds))
    : [];
  const ids = [...new Set([...held, ...chosen].map((b) => b.id))];
  if (ids.length) await lockBuses(tx, ids);
  return ids;
}

/**
 * Locks a child's year and then those after it, by their first day; null when `may` refuses the institution. The first
 * lock is a statement of its own: an approval of next year holds it until it is through, and is then seen here. Not
 * `for update`: a note's foreign key holds its enrolment under a bus's lock. Returns the fee plans, in that order.
 */
export async function lockYears(tx: Tx, enrolmentId: string, may: (institutionId: string) => boolean) {
  const years = () =>
    tx
      .select({
        studentId: enrolment.studentId,
        institutionId: enrolment.institutionId,
        feePlanId: enrolment.feePlanId,
        startDate: academicYear.startDate,
      })
      .from(enrolment)
      .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
      .$dynamic();
  const [own] = await years().where(eq(enrolment.id, enrolmentId)).for("no key update", { of: enrolment });
  if (!own || !may(own.institutionId)) return null;
  const later = await years()
    .where(and(eq(enrolment.studentId, own.studentId), gt(academicYear.startDate, own.startDate)))
    .orderBy(asc(academicYear.startDate), asc(enrolment.id))
    .for("no key update", { of: enrolment });
  return [own, ...later].map((r) => r.feePlanId);
}
