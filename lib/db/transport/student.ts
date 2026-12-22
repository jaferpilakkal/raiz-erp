// R3, one child's transport: the place, the parent to call, the months and what happened. The page checks the reader.
import { desc, eq } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { area, guardian, transportNote, userProfile } from "@/lib/db/schema";
import { listDay, startDay } from "@/lib/transport/places";
import { transportChild, usesOn, type TransportChild } from "./child";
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
  const [places, parents, activity] = await Promise.all([
    placesOf([enrolmentId]),
    db().select().from(guardian).where(eq(guardian.studentId, child.studentId)),
    db()
      .select({
        id: transportNote.id,
        summary: transportNote.summary,
        reason: transportNote.reason,
        by: userProfile.fullName,
        at: transportNote.createdAt,
      })
      .from(transportNote)
      .innerJoin(userProfile, eq(userProfile.userId, transportNote.createdBy))
      .where(eq(transportNote.enrolmentId, enrolmentId))
      .orderBy(desc(transportNote.createdAt), desc(transportNote.id)),
  ]);
  const place = placeOn(places, now);
  const order = place && (await tripOrder(place, now));
  // the parent who can be called; the form asks for the family's own number, a parent's is optional
  const named = ["father", "mother"].flatMap((r) => parents.find((p) => p.relation === r) ?? []);
  const parent = named.find((p) => p.mobile || p.whatsapp) ?? named[0];
  const phones = parent?.mobile || parent?.whatsapp ? parent : child.family;
  return {
    child,
    day,
    uses: usesOn(child, day),
    place: place &&
      order && {
        ...place,
        areaName: (await db().select({ name: area.name }).from(area).where(eq(area.id, place.areaId)))[0]!.name,
        number: order.number,
        of: order.seated.length,
      },
    parent: { name: parent?.fullName ?? null, mobile: phones.mobile, whatsapp: phones.whatsapp },
    activity,
  };
}
export type StudentTransport = NonNullable<Awaited<ReturnType<typeof studentTransport>>>;
