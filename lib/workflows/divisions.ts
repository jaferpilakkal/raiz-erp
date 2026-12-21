import { and, asc, count, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { notLeft } from "@/lib/db/hr/staff";
import { inScope, refreshDocuments, refreshDocumentsIn } from "@/lib/documents/refresh";
import { academicYear, division, enrolment, grade, staffAccess, staffMember, student } from "@/lib/db/schema";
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
import { pgError } from "./form";
import { ENROLMENT_MOVES, fromsOf } from "./transitions";

type Failure = { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };
export type DivisionResult = { ok: true; message?: string } | Failure;
const fail = (code: string, message: string, fields?: Record<string, string>): Failure => ({
  ok: false,
  error: { code, message, ...(fields && { fields }) },
});
const TEACHER = "Pick a teacher of this institution who has not left.";
const busy = (message: string) => fail("teacher_busy", message, { classTeacherId: message });

/**
 * No FK ties a class teacher to the division's centre, so this does: the Teacher role there, not left (decision 15).
 * The role's row is locked to share, so a save of roles or a leaving that takes it away waits for this naming and then
 * frees the class it made (`endClassesOf` reads afresh), or went first and this finds no role. The person's row comes
 * first (the key share the class's FK takes anyway), as HR's `lockStaff` takes it before a leaving ends the role: one
 * lock order, so naming and a leaving queue and never deadlock.
 */
async function teacherOfCentre(tx: Tx, institutionId: string, teacherId: string) {
  await tx.select({ id: staffMember.id }).from(staffMember).where(eq(staffMember.id, teacherId)).for("key share");
  const [m] = await tx
    .select({ name: staffMember.fullName })
    .from(staffMember)
    .innerJoin(
      staffAccess,
      and(
        eq(staffAccess.userId, staffMember.userId),
        eq(staffAccess.institutionId, institutionId),
        eq(staffAccess.role, "teacher"),
      ),
    )
    .where(and(eq(staffMember.id, teacherId), notLeft(today())))
    .for("share", { of: staffAccess });
  return m?.name ?? null;
}

type Year = { institutionId: string; academicYearId: string };
/**
 * Naming a teacher (B9): the Teacher role there, then one class a year. Two saves naming one teacher at once queue on
 * an advisory lock, as names do (`lockDivisionNames`), so the second sees the first's class. Null when the teacher may
 * be named, else the refusal.
 */
async function canName(tx: Tx, y: Year, teacherId: string, except?: string): Promise<Failure | null> {
  const name = await teacherOfCentre(tx, y.institutionId, teacherId);
  if (!name) return fail("teacher", TEACHER, { classTeacherId: TEACHER });
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`division_teacher:${teacherId}:${y.institutionId}:${y.academicYearId}`}))`,
  );
  const [other] = await tx
    .select({ name: division.name })
    .from(division)
    .where(
      and(
        eq(division.classTeacherId, teacherId),
        eq(division.institutionId, y.institutionId),
        eq(division.academicYearId, y.academicYearId),
        isNull(division.removedAt),
        except ? ne(division.id, except) : undefined,
      ),
    );
  return other ? busy(`${name} is already the class teacher of ${other.name}.`) : null;
}

/** "Since" for a teacher named today: the day of the save, or the year's first day when that is later (next year's class). */
async function sinceOf(tx: Tx, academicYearId: string) {
  const [y] = await tx
    .select({ start: academicYear.startDate })
    .from(academicYear)
    .where(eq(academicYear.id, academicYearId));
  const day = today();
  return y && y.start > day ? y.start : day;
}

/** The backstop under `canName`: the database's own one-class-a-year index refuses what the lock let through. */
const sameTeacher = (e: unknown) => {
  const p = pgError(e);
  if (p.code === "23505" && p.constraint === "division_teacher_year")
    return busy("This teacher is already the class teacher of another division this year.");
  throw e;
};

/**
 * A person's class places end (DR-03, DR-56): the class teacher goes from every class of this year and any after it,
 * at one institution or (null) at every one; the classes of a year that has ended stay as they were.
 */
export async function endClassesOf(tx: Tx, staffId: string, institutionId: string | null, day: string) {
  const years = tx
    .select({ id: academicYear.id })
    .from(academicYear)
    .where(
      and(gte(academicYear.endDate, day), institutionId ? eq(academicYear.institutionId, institutionId) : undefined),
    );
  await tx
    .update(division)
    .set({ classTeacherId: null, classTeacherSince: null })
    .where(and(eq(division.classTeacherId, staffId), inArray(division.academicYearId, years)));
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
        isNull(division.removedAt),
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
  return withActor(actorId, "unlock", async (tx): Promise<DivisionResult> => {
    const [g] = await tx
      .select({ programId: grade.programId })
      .from(grade)
      .where(and(eq(grade.id, d.gradeId), eq(grade.institutionId, d.institutionId), eq(grade.isActive, true)));
    if (!g) return fail("grade_not_run", "This institution does not run that grade.");
    if (d.classTeacherId) {
      const no = await canName(tx, d, d.classTeacherId);
      if (no) return no;
    }
    await lockDivisionNames(tx, d);
    if (await nameTaken(tx, d, d.name)) return taken(d.name);
    const since = d.classTeacherId ? await sinceOf(tx, d.academicYearId) : null;
    await tx.insert(division).values({ ...d, programId: g.programId, classTeacherSince: since });
    return { ok: true, message: `Division ${d.name} created.` };
  }).catch(sameTeacher);
}

/**
 * The division record behind the switch. A teacher switched off since stays on the record until changed. A rename
 * (owner decision, 23 Nov 2026) gives every card printing "grade · division" a new version in the same transaction;
 * the letter does not print the division, so its hash does not move and it keeps its version.
 */
export async function saveDivision(actorId: string, input: DivisionInput): Promise<DivisionResult> {
  const { id, name, capacity, classTeacherId } = divisionInput.parse(input);
  return withActor(actorId, "unlock", async (tx): Promise<DivisionResult> => {
    // locked before its name is read: a save that overlaps a rename then sees the new name, so any change refreshes
    const [d] = await tx
      .select()
      .from(division)
      .where(and(eq(division.id, id), isNull(division.removedAt)))
      .for("update");
    if (!d) return fail("not_found", "This division is not available to you.");
    const newTeacher = classTeacherId !== d.classTeacherId;
    if (classTeacherId && newTeacher) {
      const no = await canName(tx, d, classTeacherId, id);
      if (no) return no;
    }
    const since = !classTeacherId ? null : newTeacher ? await sinceOf(tx, d.academicYearId) : d.classTeacherSince;
    const renamed = name !== d.name;
    if (renamed) await lockDivisionNames(tx, d);
    if (renamed && (await nameTaken(tx, d, name, id))) return taken(name);
    await tx
      .update(division)
      .set({ name, capacity, classTeacherId, classTeacherSince: since })
      .where(eq(division.id, id));
    if (renamed) await refreshDocumentsIn(tx, inScope.division(id), "change");
    return { ok: true };
  }).catch(sameTeacher);
}

/**
 * "Remove division" (the owner, 8 Dec 2026): only while no enrolment, enrolled or withdrawn, names it. The row stays,
 * marked removed with who and when and without its teacher (decision 5); the database refuses a delete. The row is
 * locked first, as allocating and moving lock it: one of those running at the same time either lands before this
 * (and this is refused) or finds the division gone. The audit trigger keeps the change.
 */
export async function removeDivision(actorId: string, input: RemoveDivisionInput): Promise<DivisionResult> {
  const { id } = removeDivisionInput.parse(input);
  return withActor(actorId, "remove", async (tx) => {
    const [d] = await tx
      .select()
      .from(division)
      .where(and(eq(division.id, id), isNull(division.removedAt)))
      .for("update");
    if (!d) return fail("not_found", "This division is not available to you.");
    const [{ n }] = await tx.select({ n: count() }).from(enrolment).where(eq(enrolment.divisionId, id));
    if (n > 0)
      return fail(
        "has_students",
        `Division ${d.name} has students, enrolled or withdrawn. A division is removed only while no student is in it.`,
      );
    await tx
      .update(division)
      .set({ removedAt: new Date(), removedBy: actorId, classTeacherId: null, classTeacherSince: null })
      .where(eq(division.id, id));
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
    const [d] = await tx
      .select()
      .from(division)
      .where(and(eq(division.id, divisionId), isNull(division.removedAt)))
      .for("update");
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
    const [d] = await tx
      .select()
      .from(division)
      .where(and(eq(division.id, input.divisionId), isNull(division.removedAt)))
      .for("update");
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
