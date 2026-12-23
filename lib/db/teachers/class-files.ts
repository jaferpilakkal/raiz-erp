// Report cards and the class timetable (T6, T7, T10): only the newest of each is read, the replaced rows stay in the
// record. The pages and the file route check the reader.
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { academicYear, division, divisionTimetable, enrolment, reportCard } from "@/lib/db/schema";
import type { Term } from "@/lib/fees/terms";
import { inClassOn } from "./class";

const columns = { id: reportCard.id, fileName: reportCard.fileName, uploadedAt: reportCard.uploadedAt };
const newest = isNull(reportCard.replacedAt);

/** The year of a class, with its terms. */
export async function classTerms(divisionId: string) {
  const [y] = await db()
    .select({ startDate: academicYear.startDate, termMonths: academicYear.termMonths })
    .from(division)
    .innerJoin(academicYear, eq(academicYear.id, division.academicYearId))
    .where(eq(division.id, divisionId));
  return y!;
}

/** A term's report cards of the children now in a class, by enrolment; a child without one is not in it. */
export async function classReportCards(divisionId: string, term: Term) {
  const rows = await db()
    .select({ enrolmentId: reportCard.enrolmentId, ...columns })
    .from(reportCard)
    .innerJoin(enrolment, eq(enrolment.id, reportCard.enrolmentId))
    .where(and(eq(enrolment.divisionId, divisionId), inClassOn(), eq(reportCard.term, term), newest));
  return new Map(rows.map((r) => [r.enrolmentId, r]));
}

/** A child's report cards of the year, by term (T7). */
export const reportCardsOf = (enrolmentId: string) =>
  db()
    .select({ term: reportCard.term, ...columns })
    .from(reportCard)
    .where(and(eq(reportCard.enrolmentId, enrolmentId), newest))
    .orderBy(asc(reportCard.term));

export async function timetableOf(divisionId: string) {
  const [r] = await db()
    .select({
      id: divisionTimetable.id,
      fileName: divisionTimetable.fileName,
      uploadedAt: divisionTimetable.uploadedAt,
    })
    .from(divisionTimetable)
    .where(and(eq(divisionTimetable.divisionId, divisionId), isNull(divisionTimetable.replacedAt)));
  return r ?? null;
}

/** A report card's file, with the class its child is in now (null when in none); null for an unknown or replaced one. */
export async function reportCardFile(id: string) {
  const [r] = await db()
    .select({
      path: reportCard.path,
      institutionId: reportCard.institutionId,
      divisionId: enrolment.divisionId,
      inClass: sql<boolean>`${inClassOn()}`,
      enrolmentId: reportCard.enrolmentId,
    })
    .from(reportCard)
    .innerJoin(enrolment, eq(enrolment.id, reportCard.enrolmentId))
    .where(and(eq(reportCard.id, id), newest));
  return r ? { ...r, divisionId: r.inClass ? r.divisionId : null } : null;
}

/** A timetable's file with its class; null for an unknown or replaced one. */
export async function timetableFile(id: string) {
  const [r] = await db()
    .select({ path: divisionTimetable.path, divisionId: divisionTimetable.divisionId })
    .from(divisionTimetable)
    .where(and(eq(divisionTimetable.id, id), isNull(divisionTimetable.replacedAt)));
  return r ?? null;
}
