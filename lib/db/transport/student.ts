// R3, one child's transport: the place, the parent to call, the months and what happened. The page checks the reader.
import { desc, eq, getTableColumns, sql } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { area, enrolment, guardian, student, transportNote, userProfile } from "@/lib/db/schema";
import { listDay, startDay } from "@/lib/transport/places";
import { listedOn, parentToCall, transportChild, type TransportChild } from "./child";
import { placeOn, placesOf, routesFor, tripOrder } from "./places";

/** The routes a child without a place can be put on, with the seats taken in their days. */
export const choicesFor = async (c: TransportChild, now = today()) =>
  c.areaId
    ? routesFor({
        institutionId: c.institutionId,
        areaId: c.areaId,
        from: startDay(c.year, c.ticks, now),
        to: c.until ?? c.endDate,
        except: c.id,
      })
    : [];

export async function studentTransport(enrolmentId: string, now = today()) {
  const child = await transportChild(enrolmentId);
  if (!child) return null;
  const day = listDay(child.ownYear, now);
  const [places, parents, verifier, activity] = await Promise.all([
    placesOf([enrolmentId]),
    db()
      .select(getTableColumns(guardian))
      .from(guardian)
      .innerJoin(student, eq(student.familyId, guardian.familyId))
      .where(eq(student.id, child.studentId)),
    db()
      .select({ name: userProfile.fullName })
      .from(enrolment)
      .innerJoin(userProfile, eq(userProfile.userId, enrolment.pinVerifiedBy))
      .where(eq(enrolment.id, enrolmentId)),
    db()
      .select({
        id: transportNote.id,
        summary: transportNote.summary,
        reason: transportNote.reason,
        // only a parent has no profile: their own note (the pin)
        by: sql<string>`coalesce(${userProfile.fullName}, 'Parent')`,
        at: transportNote.createdAt,
      })
      .from(transportNote)
      .leftJoin(userProfile, eq(userProfile.userId, transportNote.createdBy))
      .where(eq(transportNote.enrolmentId, enrolmentId))
      .orderBy(desc(transportNote.createdAt), desc(transportNote.id)),
  ]);
  const place = placeOn(places, now);
  const order = place && (await tripOrder(place, now));
  return {
    child,
    day,
    uses: listedOn(child, day),
    place: place &&
      order && {
        ...place,
        areaName: (await db().select({ name: area.name }).from(area).where(eq(area.id, place.areaId)))[0]!.name,
        number: order.number,
        of: order.seated.length,
      },
    parent: parentToCall(parents, child.family),
    pinVerifiedBy: verifier[0]?.name ?? null,
    activity,
  };
}
export type StudentTransport = NonNullable<Awaited<ReturnType<typeof studentTransport>>>;
