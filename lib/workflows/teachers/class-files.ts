// Report cards and the class timetable (T10): the only writer of `report_card` and `division_timetable`. The class
// teacher of the day alone (gap 15). Replace marks the old row and adds one; the old file stays.
import { and, eq, isNull } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import type { Tx } from "@/lib/db/client";
import { division, divisionTimetable, enrolment, reportCard } from "@/lib/db/schema";
import { inClassOn } from "@/lib/db/teachers/class";
import { classStudent } from "@/lib/db/teachers/student";
import type { ReportCardInput, TimetableInput } from "@/lib/validators/teachers";
import { done, fail, type BooksResult } from "@/lib/workflows/books/run";
import { saving, store, taught, type RemarkFile } from "./files";

const NO_STUDENT = fail("not_found", "This student is not available to you.");
const NO_CLASS = fail("not_found", "This class is not available to you.");
const NOT_PDF = fail("not_pdf", "The report card must be a PDF.");

/** The child in the class, their row locked: a move or a second upload waits. */
async function childIn(tx: Tx, divisionId: string, enrolmentId: string) {
  const [row] = await tx
    .select({ institutionId: enrolment.institutionId, academicYearId: enrolment.academicYearId })
    .from(enrolment)
    .where(and(eq(enrolment.id, enrolmentId), eq(enrolment.divisionId, divisionId), inClassOn()))
    .for("no key update");
  return row ?? null;
}

export async function uploadReportCard(
  actor: AuthUser,
  { divisionId, enrolmentId, term }: ReportCardInput,
  file: RemarkFile,
): Promise<BooksResult> {
  const institutionId = await taught(actor, divisionId);
  if (!institutionId || !(await classStudent(divisionId, enrolmentId))) return NO_STUDENT;
  if (!/\.pdf$/i.test(file.name) || file.bytes.toString("latin1", 0, 5) !== "%PDF-") return NOT_PDF;
  const stored = await store(institutionId, file);
  if (!stored.ok) return stored.error.code === "not_a_document" ? NOT_PDF : stored;
  return saving(actor, [stored], async (tx) => {
    const child = (await taught(actor, divisionId, tx)) && (await childIn(tx, divisionId, enrolmentId));
    if (!child) return NO_STUDENT;
    await tx
      .update(reportCard)
      .set({ replacedAt: new Date(), replacedBy: actor.id })
      .where(and(eq(reportCard.enrolmentId, enrolmentId), eq(reportCard.term, term), isNull(reportCard.replacedAt)));
    await tx
      .insert(reportCard)
      .values({ enrolmentId, ...child, term, path: stored.path, fileName: stored.fileName, uploadedBy: actor.id });
    return done;
  });
}

export async function uploadTimetable(
  actor: AuthUser,
  { divisionId }: TimetableInput,
  file: RemarkFile,
): Promise<BooksResult> {
  const institutionId = await taught(actor, divisionId);
  if (!institutionId) return NO_CLASS;
  const stored = await store(institutionId, file);
  if (!stored.ok) return stored;
  return saving(actor, [stored], async (tx) => {
    // the lock first: a change of the class's teacher at the same moment is seen by the check after it
    await tx.select({ id: division.id }).from(division).where(eq(division.id, divisionId)).for("no key update");
    if (!(await taught(actor, divisionId, tx))) return NO_CLASS;
    await tx
      .update(divisionTimetable)
      .set({ replacedAt: new Date(), replacedBy: actor.id })
      .where(and(eq(divisionTimetable.divisionId, divisionId), isNull(divisionTimetable.replacedAt)));
    await tx
      .insert(divisionTimetable)
      .values({ institutionId, divisionId, path: stored.path, fileName: stored.fileName, uploadedBy: actor.id });
    return done;
  });
}
