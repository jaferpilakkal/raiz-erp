import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { refreshDocuments } from "@/lib/documents/refresh";
import { division, enrolment, grade, institutionProgram, staffMember, student } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import {
  allocateInput,
  divisionInput,
  newDivisionInput,
  type AllocateInput,
  type DivisionInput,
  type NewDivisionInput,
} from "@/lib/validators/divisions";
import { ENROLMENT_MOVES, fromsOf } from "./transitions";

export type DivisionResult = { ok: true; message?: string } | { ok: false; error: { code: string; message: string } };
const fail = (code: string, message: string) => ({ ok: false, error: { code, message } }) as const;
const TEACHER = "Pick an active class teacher of this centre.";

/** No FK ties a class teacher to the division's centre (staff_member is per centre), so this does. */
async function teacherOfCentre(tx: Tx, institutionId: string, teacherId: string) {
  const [m] = await tx
    .select({ id: staffMember.id })
    .from(staffMember)
    .where(
      and(eq(staffMember.id, teacherId), eq(staffMember.institutionId, institutionId), eq(staffMember.isActive, true)),
    );
  return Boolean(m);
}

/** "+ New division" (screen 8): a grade the centre runs, a name not yet used in that grade and year. */
export async function createDivision(actorId: string, input: NewDivisionInput): Promise<DivisionResult> {
  const d = newDivisionInput.parse(input);
  return withActor(actorId, "unlock", async (tx) => {
    const [g] = await tx
      .select({ programId: grade.programId })
      .from(grade)
      .innerJoin(
        institutionProgram,
        and(eq(institutionProgram.programId, grade.programId), eq(institutionProgram.institutionId, d.institutionId)),
      )
      .where(and(eq(grade.id, d.gradeId), eq(grade.isActive, true)));
    if (!g) return fail("grade_not_run", "This centre does not run that grade.");
    if (d.classTeacherId && !(await teacherOfCentre(tx, d.institutionId, d.classTeacherId)))
      return fail("teacher", TEACHER);
    const [taken] = await tx
      .select({ id: division.id })
      .from(division)
      .where(
        and(
          eq(division.institutionId, d.institutionId),
          eq(division.academicYearId, d.academicYearId),
          eq(division.gradeId, d.gradeId),
          sql`lower(${division.name}) = lower(${d.name})`, // "7-a" is the same division as "7-A"
        ),
      );
    if (taken) return fail("duplicate", `There is already a division ${d.name} in this grade.`);
    await tx.insert(division).values({ ...d, programId: g.programId });
    return { ok: true, message: `Division ${d.name} created.` };
  });
}

/** The division record behind the switch. A teacher switched off since stays on the record until changed. */
export async function saveDivision(actorId: string, input: DivisionInput): Promise<DivisionResult> {
  const { id, capacity, classTeacherId } = divisionInput.parse(input);
  return withActor(actorId, "unlock", async (tx) => {
    const [d] = await tx.select().from(division).where(eq(division.id, id));
    if (!d) return fail("not_found", "This division is not available to you.");
    if (
      classTeacherId &&
      classTeacherId !== d.classTeacherId &&
      !(await teacherOfCentre(tx, d.institutionId, classTeacherId))
    )
      return fail("teacher", TEACHER);
    await tx.update(division).set({ capacity, classTeacherId }).where(eq(division.id, id));
    return { ok: true };
  });
}

export type AllocateResult =
  { ok: true; message: string; warning?: string } | { ok: false; error: { code: string; message: string } };

/**
 * "Move selected to … Allocate" (screen 8, data-model §6): every selected student becomes Enrolled in the division, or
 * none does. The division row is locked first, so allocations into one division queue and its count is exact; then the
 * enrolments in id order, so two allocations of overlapping students cannot deadlock. Over capacity warns, never
 * blocks (requirements §5). Each student's ID and OT cards are written in the same transaction (M8).
 */
export async function allocateDivision(actorId: string, input: AllocateInput): Promise<AllocateResult> {
  const { divisionId, enrolment: ids } = allocateInput.parse(input);
  return withActor(actorId, "allocate", async (tx) => {
    const [d] = await tx.select().from(division).where(eq(division.id, divisionId)).for("update");
    if (!d) return fail("not_found", "This division is not available to you.");
    const rows = await tx
      .select({
        id: enrolment.id,
        status: enrolment.status,
        institutionId: enrolment.institutionId,
        academicYearId: enrolment.academicYearId,
        gradeId: enrolment.gradeId,
        name: student.fullName,
      })
      .from(enrolment)
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .where(inArray(enrolment.id, ids))
      .orderBy(asc(enrolment.id))
      .for("update", { of: enrolment });
    // no names here: a crafted id may be another centre's student
    if (
      rows.some(
        (e) => e.institutionId !== d.institutionId || e.academicYearId !== d.academicYearId || e.gradeId !== d.gradeId,
      )
    )
      return fail("wrong_grade", "Some of these students are not in this division's grade and year. Reload the page.");
    const moved = rows.filter((e) => e.status !== "approved");
    if (rows.length !== ids.length || moved.length)
      return fail(
        "stale",
        `${moved.map((e) => e.name).join(", ") || "Some of these students"} cannot be allocated any more. Reload the page.`,
      );

    const done = await tx
      .update(enrolment)
      .set({
        divisionId: d.id,
        status: "enrolled",
        allocatedBy: actorId,
        allocatedAt: new Date(),
        version: sql`${enrolment.version} + 1`,
      })
      .where(and(inArray(enrolment.id, ids), inArray(enrolment.status, fromsOf(ENROLMENT_MOVES, "enrolled"))))
      .returning({ id: enrolment.id });
    if (done.length !== ids.length) throw new Error("allocateDivision: a locked enrolment changed status");
    // ID card and OT card v1 for each (requirements §4.9): from allocation, never a button
    for (const e of rows) await refreshDocuments(tx, e.id);

    const [{ n }] = await tx
      .select({ n: count() })
      .from(enrolment)
      .where(and(eq(enrolment.divisionId, d.id), eq(enrolment.status, "enrolled")));
    const message = `Allocated ${done.length} to ${d.name}.`;
    return n > d.capacity
      ? {
          ok: true,
          message,
          warning: `${d.name} now has ${n} students for ${d.capacity} place${d.capacity === 1 ? "" : "s"}.`,
        }
      : { ok: true, message };
  });
}
