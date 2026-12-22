// R2, Students: every child of one institution who uses transport in its opening year, from approval until they leave.
import { and, eq, inArray } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { enrolment } from "@/lib/db/schema";
import { openingYears } from "@/lib/db/years";
import { listDay } from "@/lib/transport/places";
import { transportChildren, usesOn } from "./child";
import { placeOn, placesOf } from "./places";

/** The children with the place each has on the day the lists show, or takes up later; null is "Not assigned". */
export async function transportStudents(institutionId: string, now = today()) {
  const [year] = await openingYears([institutionId], now);
  if (!year) return [];
  const day = listDay(year, now);
  const children = (
    await transportChildren(
      and(
        eq(enrolment.institutionId, institutionId),
        eq(enrolment.academicYearId, year.id),
        eq(enrolment.transportOptIn, true),
        inArray(enrolment.status, ["approved", "enrolled"]),
      ),
    )
  ).filter((c) => usesOn(c, day));
  const places = await placesOf(children.map((c) => c.id));
  return children.map((c) => {
    const place = placeOn(
      places.filter((p) => p.enrolmentId === c.id),
      day,
    );
    return { ...c, place };
  });
}
export type TransportStudent = Awaited<ReturnType<typeof transportStudents>>[number];
