import { and, eq } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { division, grade, institutionProgram, staffMember } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { divisionInput, newDivisionInput, type DivisionInput, type NewDivisionInput } from "@/lib/validators/divisions";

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
      .where(eq(grade.id, d.gradeId));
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
          eq(division.name, d.name),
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
