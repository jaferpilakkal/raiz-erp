// The acting class teacher (stage 2, decision 3; T4): the only writer of acting_class_teacher.
import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { teacherOfCentre } from "@/lib/db/hr/staff";
import { academicYear, actingClassTeacher, division, staffEmployment, staffLeave } from "@/lib/db/schema";
import { done, fail, run, type BooksResult } from "@/lib/workflows/books/run";

export type ActingInput = { institutionId: string; divisionId: string; leaveId: string; staffId: string };

const NOT_THERE = fail("not_found", "This class is not available to you.");

export function nameActingTeacher(actor: AuthUser, input: ActingInput): Promise<BooksResult> {
  return run(actor.id, "teachers", (tx) => nameActing(tx, actor, input));
}

/**
 * Names who acts for one long leave of a class teacher, in the caller's transaction: anyone on the teachers list there
 * (one with a class of their own too), in place of whoever was named before. The division is locked first, as its saves
 * lock it, and the leave to share, so a change of teacher or a removal of the leave either ends this place or goes first.
 */
export async function nameActing(tx: Tx, actor: AuthUser, input: ActingInput): Promise<BooksResult> {
  const { institutionId, divisionId, leaveId, staffId } = input;
  if (!authorize(actor, "teachers.manage", { institutionId }).ok) return NOT_THERE;
  const [d] = await tx
    .select({ teacher: division.classTeacherId, from: academicYear.startDate, to: academicYear.endDate })
    .from(division)
    .innerJoin(academicYear, eq(academicYear.id, division.academicYearId))
    .where(and(eq(division.id, divisionId), eq(division.institutionId, institutionId), isNull(division.removedAt)))
    .for("update", { of: division });
  if (!d) return NOT_THERE;
  const [leave] = await tx
    .select({
      staffId: staffEmployment.staffId,
      long: staffLeave.longLeave,
      from: staffLeave.fromDate,
      to: staffLeave.toDate,
    })
    .from(staffLeave)
    .innerJoin(staffEmployment, eq(staffEmployment.id, staffLeave.employmentId))
    .where(and(eq(staffLeave.id, leaveId), isNull(staffLeave.removedAt)))
    .for("share", { of: staffLeave });
  if (!leave || leave.staffId !== d.teacher) return NOT_THERE;
  if (!leave.long) return fail("no_long_leave", "An acting teacher is named for a long leave of the class teacher.");
  if (leave.to < today() || leave.from > d.to || leave.to < d.from)
    return fail("leave_over", "That leave is over, or is not in this class's school year.");
  if (!(await teacherOfCentre(tx, institutionId, leave.staffId)))
    return fail("class_teacher", "The class teacher is not on the teachers list here. Choose a class teacher first.");
  if (staffId === leave.staffId) return fail("own_class", "Choose somebody else: this is the class teacher.");
  if (!(await teacherOfCentre(tx, institutionId, staffId)))
    return fail("teacher", "Pick a teacher of this institution who has not left.");
  await end(tx, and(eq(actingClassTeacher.divisionId, divisionId), eq(actingClassTeacher.leaveId, leaveId))!);
  await tx.insert(actingClassTeacher).values({ institutionId, divisionId, leaveId, staffId, namedBy: actor.id });
  return done;
}

/** Ends the live places that match; who did it is the transaction's actor. */
const end = (tx: Tx, where: ReturnType<typeof eq>) =>
  tx
    .update(actingClassTeacher)
    .set({ endedAt: new Date(), endedBy: sql`nullif(current_setting('app.actor_id', true), '')::uuid` })
    .where(and(where, isNull(actingClassTeacher.endedAt)));

/**
 * The places that end: a leave's (removed), some divisions' (the class changes its teacher or is removed), or those in
 * which a person acts, at one institution or (null) everywhere, in this year's classes and later ones.
 */
export async function endActing(
  tx: Tx,
  where:
    { leaveId: string } | { divisionIds: string[] } | { staffId: string; institutionId: string | null; day: string },
) {
  if ("leaveId" in where) return void (await end(tx, eq(actingClassTeacher.leaveId, where.leaveId)));
  if ("divisionIds" in where) return void (await end(tx, inArray(actingClassTeacher.divisionId, where.divisionIds)));
  const { staffId, institutionId, day } = where;
  const notOver = tx
    .select({ id: division.id })
    .from(division)
    .innerJoin(academicYear, eq(academicYear.id, division.academicYearId))
    .where(gte(academicYear.endDate, day));
  await end(
    tx,
    and(
      eq(actingClassTeacher.staffId, staffId),
      institutionId ? eq(actingClassTeacher.institutionId, institutionId) : undefined,
      inArray(actingClassTeacher.divisionId, notOver),
    )!,
  );
}

/** HR's start found that a bare name is this record (DR-76): the places it acts in go there, before the name is gone. */
export async function moveActing(tx: Tx, from: string, to: string) {
  await tx.update(actingClassTeacher).set({ staffId: to }).where(eq(actingClassTeacher.staffId, from));
}
