// R2, Students: every child of one institution who uses transport in its opening year, from approval until they leave;
// and Y8, the same for the year after it, which the coordinator checks before it begins.
import { and, eq, inArray, lt } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { academicYear, enrolment, student } from "@/lib/db/schema";
import { openingYears, type InstitutionYear } from "@/lib/db/years";
import { whyNotPlaced } from "@/lib/transport/next-year";
import { listDay } from "@/lib/transport/places";
import { listedOn, transportChildren, usesOn } from "./child";
import { placeOn, placesOf, riddenOf, routesFor } from "./places";

/**
 * The children with the place each has on the day the lists show, or takes up later; null is "Not assigned". Of the year
 * the institution's pages open on, or of `picked`.
 */
export async function transportStudents(institutionId: string, now = today(), picked?: InstitutionYear) {
  const year = picked ?? (await openingYears([institutionId], now))[0];
  if (!year) return [];
  const day = listDay(year, now);
  const children = (
    await transportChildren(
      and(
        eq(enrolment.institutionId, institutionId),
        eq(enrolment.academicYearId, year.id),
        eq(enrolment.transportOptIn, true),
      ),
    )
  ).filter((c) => listedOn(c, day));
  const places = await placesOf(children.map((c) => c.id));
  return (
    children
      .map((c) => {
        const place = placeOn(
          places.filter((p) => p.enrolmentId === c.id),
          day,
        );
        return { ...c, place };
      })
      // one who is leaving is listed while they ride; without a place there is nothing left to give them
      .filter((c) => c.place || usesOn(c, day))
  );
}
export type TransportStudent = Awaited<ReturnType<typeof transportStudents>>[number];

const mine = alias(student, "mine");
/** Whatever became of it: a child who left and comes back is not new. */
const before = (next: InstitutionYear) => lt(academicYear.startDate, next.startDate);

/**
 * Y8: who uses transport next year, with their place when it goes on, and why when it does not (`why`). `was`: this year's
 * area, when next year's is another one. `newFamily`: nobody of the family was at Raiz before.
 */
export async function nextYearStudents(next: InstitutionYear, now = today()) {
  const children = await transportStudents(next.institutionId, now, next);
  const ids = children.map((c) => c.studentId);
  if (!ids.length) return [];
  const [earlier, known] = await Promise.all([
    transportChildren(and(inArray(enrolment.studentId, ids), before(next))),
    db()
      .selectDistinct({ id: mine.id })
      .from(enrolment)
      .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .innerJoin(mine, eq(mine.familyId, student.familyId))
      .where(and(before(next), inArray(mine.id, ids))),
  ]);
  const ofFamily = new Set(known.map((k) => k.id));
  const places = await riddenOf(earlier.map((c) => c.id));
  const rows = children.map((n) => {
    const c = earlier
      .filter((o) => o.studentId === n.studentId)
      .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
    const rode = c && places.filter((p) => p.enrolmentId === c.id).at(-1);
    const why = n.place ? null : whyNotPlaced(n, c && { ...c, rode: rode?.lastDay === c.endDate });
    return {
      ...n,
      newFamily: !ofFamily.has(n.studentId),
      was: why === "New area" ? c!.areaName : null,
      why,
      routeId: rode?.routeId,
    };
  });
  // nothing changed for these, so it is their route's matter; one read for an area, however many children it has
  const areas = [...new Set(rows.flatMap((r) => (r.place || r.why || !r.areaId ? [] : [r.areaId])))];
  const days = { from: listDay(next, now), to: next.endDate, except: "" };
  const routes = new Map(
    await Promise.all(
      areas.map(
        async (areaId) => [areaId, await routesFor({ institutionId: next.institutionId, areaId, ...days })] as const,
      ),
    ),
  );
  return rows.map(({ routeId, ...r }) => {
    if (r.place || r.why) return r;
    const route = routes.get(r.areaId!)?.find((x) => x.id === routeId);
    const full = route && route.taken >= route.seats;
    return { ...r, why: !route ? "This year's route changed" : full ? "This year's trip is full" : "No place yet" };
  });
}
export type NextYearStudent = Awaited<ReturnType<typeof nextYearStudents>>[number];
