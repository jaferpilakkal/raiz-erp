// Remarks about a student (T7): the only writer of `student_remark`. The class teacher of the day writes, corrects and
// removes (gap 10); the coordinator who covers the class reads only (gap 15).
import { and, eq } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db, type Db, type Tx } from "@/lib/db/client";
import { enrolment, studentRemark } from "@/lib/db/schema";
import { classAccess } from "@/lib/db/teachers/classes";
import { studentRemarksOf } from "@/lib/db/teachers/student";
import type { AddStudentRemarkInput, StudentRemarksInput } from "@/lib/validators/teachers";
import { done, fail, type BooksResult } from "@/lib/workflows/books/run";
import { changes, saving, STALE, store, storeAll, type RemarkFile } from "./files";

const NOT_THERE = fail("not_found", "This student is not available to you.");

/** The institution of the class, when the actor has it today as its teacher. */
async function taught(actor: AuthUser, divisionId: string, q: Db | Tx = db()) {
  const access = await classAccess(actor, divisionId, today(), q);
  return access?.as === "teacher" ? access.institutionId : null;
}

/**
 * Inside the save: the class is still theirs and the child still in it. The enrolment's row is locked, so a move or a
 * second save of these remarks waits.
 */
async function theirs(tx: Tx, actor: AuthUser, at: { divisionId: string; enrolmentId: string }) {
  if (!(await taught(actor, at.divisionId, tx))) return null;
  const [row] = await tx
    .select({
      studentId: enrolment.studentId,
      institutionId: enrolment.institutionId,
      academicYearId: enrolment.academicYearId,
    })
    .from(enrolment)
    .where(
      and(eq(enrolment.id, at.enrolmentId), eq(enrolment.divisionId, at.divisionId), eq(enrolment.status, "enrolled")),
    )
    .for("no key update");
  return row ?? null;
}

export async function addStudentRemark(
  actor: AuthUser,
  input: AddStudentRemarkInput,
  file: RemarkFile | null,
): Promise<BooksResult> {
  const { divisionId, enrolmentId, kind, text } = input;
  const institutionId = await taught(actor, divisionId);
  if (!institutionId) return NOT_THERE;
  const stored = file && (await store(institutionId, file));
  if (stored && !stored.ok) return stored;
  return saving(actor, stored ? [stored] : [], async (tx) => {
    const child = await theirs(tx, actor, input);
    if (!child) return NOT_THERE;
    await tx.insert(studentRemark).values({
      enrolmentId,
      institutionId: child.institutionId,
      academicYearId: child.academicYearId,
      kind,
      text,
      path: stored?.path,
      fileName: stored?.fileName,
      addedBy: actor.id,
    });
    return done;
  });
}

/** Behind the switch: any remark listed for the child, an earlier class's too. `files` holds replacements by id. */
export async function saveStudentRemarks(
  actor: AuthUser,
  input: StudentRemarksInput,
  files: Record<string, RemarkFile> = {},
): Promise<BooksResult> {
  const institutionId = await taught(actor, input.divisionId);
  if (!institutionId) return NOT_THERE;
  const all = await storeAll(institutionId, files, input.gone);
  if (!all.ok) return all;
  return saving(actor, [...all.stored.values()], async (tx) => {
    const child = await theirs(tx, actor, input);
    if (!child) return NOT_THERE;
    const own = await studentRemarksOf(child.studentId, child.institutionId, tx);
    const changed = changes(actor, own, input, all.stored);
    if (!changed) return STALE;
    for (const { id, set } of changed) await tx.update(studentRemark).set(set).where(eq(studentRemark.id, id));
    return done;
  });
}
