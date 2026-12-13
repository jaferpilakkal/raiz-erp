import { and, asc, count, eq, inArray, ne, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { inScope, refreshDocuments, refreshDocumentsIn } from "@/lib/documents/refresh";
import { division, enrolment, grade, institutionProgram, staffMember, student } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import {
  allocateInput,
  divisionInput,
  newDivisionInput,
  removeDivisionInput,
  type AllocateInput,
  type DivisionInput,
  type NewDivisionInput,
  type RemoveDivisionInput,
} from "@/lib/validators/divisions";
import type { MoveDivisionInput } from "@/lib/validators/students";
import { ENROLMENT_MOVES, fromsOf } from "./transitions";

type Failure = { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };
export type DivisionResult = { ok: true; message?: string } | Failure;
const fail = (code: string, message: string, fields?: Record<string, string>): Failure => ({
  ok: false,
  error: { code, message, ...(fields && { fields }) },
});
const TEACHER = "Pick an active class teacher of this institution.";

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

type Place = { institutionId: string; academicYearId: string; gradeId: string };
/**
 * Serialises naming within one institution, grade and year (ADR-022): the unique key compares names as typed, so
 * "7-A" and "7-a" saved at once would both pass `nameTaken` without it. Take it before `nameTaken`.
 */
export async function lockDivisionNames(tx: Tx, p: Place) {
  const key = `division_name:${p.institutionId}:${p.academicYearId}:${p.gradeId}`;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
}
/** A name in use by another division of the grade and year: "7-a" is the same division as "7-A". */
async function nameTaken(tx: Tx, p: Place, name: string, except?: string) {
  const [hit] = await tx
    .select({ id: division.id })
    .from(division)
    .where(
      and(
        eq(division.institutionId, p.institutionId),
        eq(division.academicYearId, p.academicYearId),
        eq(division.gradeId, p.gradeId),
        sql`lower(${division.name}) = lower(${name})`,
        except ? ne(division.id, except) : undefined,
      ),
    );
  return Boolean(hit);
}
const taken = (name: string) => {
  const message = `There is already a division ${name} in this grade.`;
  return fail("duplicate", message, { name: message });
};

/** Over capacity warns, never blocks (requirements §5); call with the division row locked, so the count is exact. */
async function overCapacity(tx: Tx, d: { id: string; name: string; capacity: number }) {
  const [{ n }] = await tx
    .select({ n: count() })
    .from(enrolment)
    .where(and(eq(enrolment.divisionId, d.id), eq(enrolment.status, "enrolled")));
  return n > d.capacity
    ? `${d.name} now has ${n} students for ${d.capacity} place${d.capacity === 1 ? "" : "s"}.`
    : undefined;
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
    if (!g) return fail("grade_not_run", "This institution does not run that grade.");
    if (d.classTeacherId && !(await teacherOfCentre(tx, d.institutionId, d.classTeacherId)))
      return fail("teacher", TEACHER);
    await lockDivisionNames(tx, d);
    if (await nameTaken(tx, d, d.name)) return taken(d.name);
    await tx.insert(division).values({ ...d, programId: g.programId });
    return { ok: true, message: `Division ${d.name} created.` };
  });
}

/**
 * The division record behind the switch. A teacher switched off since stays on the record until changed. A rename
 * (owner decision, 23 Nov 2026) gives every card printing "grade · division" a new version in the same transaction;
 * the letter does not print the division, so its hash does not move and it keeps its version.
 */
export async function saveDivision(actorId: string, input: DivisionInput): Promise<DivisionResult> {
  const { id, name, capacity, classTeacherId } = divisionInput.parse(input);
  return withActor(actorId, "unlock", async (tx) => {
    // locked before its name is read: a save that overlaps a rename then sees the new name, so any change refreshes
    const [d] = await tx.select().from(division).where(eq(division.id, id)).for("update");
    if (!d) return fail("not_found", "This division is not available to you.");
    if (
      classTeacherId &&
      classTeacherId !== d.classTeacherId &&
      !(await teacherOfCentre(tx, d.institutionId, classTeacherId))
    )
      return fail("teacher", TEACHER);
    const renamed = name !== d.name;
    if (renamed) await lockDivisionNames(tx, d);
    if (renamed && (await nameTaken(tx, d, name, id))) return taken(name);
    await tx.update(division).set({ name, capacity, classTeacherId }).where(eq(division.id, id));
    if (renamed) await refreshDocumentsIn(tx, inScope.division(id), "change");
    return { ok: true };
  });
}

/**
 * "Remove division" (the owner, 8 Dec 2026): only while no enrolment, enrolled or withdrawn, names it. The row is
 * locked first, as allocating and moving lock it: one of those running at the same time either lands before this
 * (and this is refused) or finds the division gone. The audit trigger keeps the removed row with who removed it.
 */
export async function removeDivision(actorId: string, input: RemoveDivisionInput): Promise<DivisionResult> {
  const { id } = removeDivisionInput.parse(input);
  return withActor(actorId, "remove", async (tx) => {
    const [d] = await tx.select().from(division).where(eq(division.id, id)).for("update");
    if (!d) return fail("not_found", "This division is not available to you.");
    const [{ n }] = await tx.select({ n: count() }).from(enrolment).where(eq(enrolment.divisionId, id));
    if (n > 0)
      return fail(
        "has_students",
        `Division ${d.name} has students, enrolled or withdrawn. A division is removed only while no student is in it.`,
      );
    await tx.delete(division).where(eq(division.id, id));
    return { ok: true, message: `Division ${d.name} removed.` };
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

    const warning = await overCapacity(tx, d);
    const message = `Allocated ${done.length} to ${d.name}.`;
    return warning ? { ok: true, message, warning } : { ok: true, message };
  });
}

export type MoveResult = { ok: true; warning?: string } | Failure;

/**
 * The Division section of the student record (screen 12, behind the switch; owner decision 23 Nov 2026, ADR-022): an
 * Enrolled student moves to another division of their own institution, year and grade. The target division is locked
 * first, then the enrolment (allocation's order, so the two never deadlock); the enrolment's version refuses a stale
 * page. The ID and OT cards get a new version (reason "change"); the roll is computed on read, so both rolls follow.
 * Over capacity warns, as allocation does. The action has authorized `enrolment.allocate` against the enrolment.
 */
export async function moveStudent(actorId: string, enrolmentId: string, input: MoveDivisionInput): Promise<MoveResult> {
  return withActor(actorId, "unlock", async (tx) => {
    const [d] = await tx.select().from(division).where(eq(division.id, input.divisionId)).for("update");
    const [e] = await tx.select().from(enrolment).where(eq(enrolment.id, enrolmentId)).for("update");
    if (!e) return fail("not_found", "This student is not available to you.");
    // an unknown id and another centre's division get the same answer as another grade's
    if (!d || d.institutionId !== e.institutionId || d.academicYearId !== e.academicYearId || d.gradeId !== e.gradeId) {
      const message = "Choose a division of this student's grade and year.";
      return fail("wrong_grade", message, { divisionId: message });
    }
    if (e.version !== input.version)
      return fail("stale", "Someone else changed this student since you opened it. Reload the page to see it.");
    if (e.status !== "enrolled") return fail("not_enrolled", "Only an Enrolled student moves to another division.");
    if (e.divisionId === d.id) return { ok: true };
    await tx
      .update(enrolment)
      .set({ divisionId: d.id, version: sql`${enrolment.version} + 1` })
      .where(eq(enrolment.id, enrolmentId));
    await refreshDocuments(tx, enrolmentId, "change");
    const warning = await overCapacity(tx, d);
    return warning ? { ok: true, warning } : { ok: true };
  });
}
