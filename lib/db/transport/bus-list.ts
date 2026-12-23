// A bus's list in pick-up order (R6, R9): one order for each trip, both institutions' children in it.
import { and, asc, eq, getTableColumns, inArray, isNull } from "drizzle-orm";
import { stamp } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import { db, type Db, type Tx } from "@/lib/db/client";
import { busRoute, enrolment, guardian, student } from "@/lib/db/schema";
import { ridesOn, seatedOn } from "@/lib/transport/places";
import { atPin, parentToCall, transportChildren } from "./child";
import { listDays, onTrip, placesOnBuses } from "./places";

/**
 * Each trip of a bus on the day each institution's lists show (gap 4): the first always, the second only when it has
 * students or a route. A child who skips that month is left out and keeps the number. Of a child only what the other
 * institution's coordinator may see too; the caller has checked that the bus is theirs.
 */
export async function busTrips(busId: string, day = today(), q: Db | Tx = db()) {
  const all = await placesOnBuses([busId], q);
  const routes = await q
    .select({ name: busRoute.name, trip: busRoute.trip })
    .from(busRoute)
    .where(and(eq(busRoute.busId, busId), isNull(busRoute.removedAt)))
    .orderBy(asc(busRoute.name));
  const dayOf = await listDays([...new Set(all.map((p) => p.institutionId))], day, q);
  const seatedNow = seatedOn(all, (p) => dayOf(p.institutionId));
  const ids = seatedNow.map((p) => p.enrolmentId);
  const children = ids.length ? await transportChildren(inArray(enrolment.id, ids), q) : [];
  const parents = children.length
    ? await q
        // once per child, so a brother's row carries the same parents under his own id
        .select({ ...getTableColumns(guardian), studentId: student.id })
        .from(guardian)
        .innerJoin(student, eq(student.familyId, guardian.familyId))
        .where(
          inArray(
            student.id,
            children.map((c) => c.studentId),
          ),
        )
    : [];
  return ([1, 2] as const)
    .map((trip) => {
      const seated = onTrip(seatedNow, { busId, trip });
      const skipped: string[] = []; // the list day of each one left out
      const rows = seated.flatMap((p, i) => {
        const c = children.find((x) => x.id === p.enrolmentId)!;
        const list = dayOf(p.institutionId);
        if (!ridesOn(c.year, c.ticks, list)) {
          skipped.push(list);
          return [];
        }
        return {
          placeId: p.id,
          enrolmentId: c.id,
          number: i + 1,
          name: c.name,
          institutionId: c.institutionId,
          institutionName: c.institutionName,
          gradeName: c.gradeName,
          divisionName: c.divisionName,
          pickupPoint: p.pickupPoint,
          // a verified pin speaks for the point it stands at, not for the one a place has until a change begins
          pinUnverified: p.pinLat !== null && (c.pinVerifiedAt === null || !atPin(p, c)),
          parent: parentToCall(
            parents.filter((g) => g.studentId === c.studentId),
            c.family,
          ),
        };
      });
      return { trip, routes: [...new Set(routes.filter((r) => r.trip === trip).map((r) => r.name))], rows, skipped };
    })
    .filter((t) => t.trip === 1 || t.rows.length || t.skipped.length || t.routes.length);
}
export type BusTrip = Awaited<ReturnType<typeof busTrips>>[number];

/** What a trip's list showed behind the switch: who, under which number. */
export const orderStamp = (rows: Pick<BusTrip["rows"][number], "placeId" | "number">[]) =>
  stamp(rows.map((r) => [r.placeId, r.number]));
