import "./setup";
import { and, eq, gt, inArray, max } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { changeLog, division, enrolment, grade, staffMember } from "@/lib/db/schema";
import { approveApplication } from "@/lib/workflows/approve";
import { pgError } from "@/lib/workflows/form";
import { createDivision, saveDivision } from "@/lib/workflows/divisions";
import { saveStaffMembers } from "@/lib/workflows/masters";
import { fixtures, gradeId, OFFICER, RLC, RZG, YEAR } from "./forms";

const TAG = `m7div-${Date.now()}`;
const PREV_YEAR = "33333333-3333-4333-8333-333333333332";
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COORD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // Raiz Learning Centre coordinator
const f = fixtures(TAG);
const divisions: string[] = [];
const staff: string[] = [];
afterAll(async () => {
  await f.cleanup(); // enrolments first: they reference the divisions
  if (divisions.length) await db().delete(division).where(inArray(division.id, divisions));
  if (staff.length) await db().delete(staffMember).where(inArray(staffMember.id, staff));
});

/** The constraint a write breaks, or "" when it succeeds. */
const broken = async (write: Promise<unknown>) => {
  try {
    await write;
    return "";
  } catch (e) {
    return pgError(e).constraint;
  }
};

const lastLogId = async () =>
  (
    await db()
      .select({ m: max(changeLog.id) })
      .from(changeLog)
  )[0].m ?? 0;
const logsAfter = (id: number, table: string) =>
  db()
    .select()
    .from(changeLog)
    .where(and(gt(changeLog.id, id), eq(changeLog.tableName, table)));
const member = async (id: string) => (await db().select().from(staffMember).where(eq(staffMember.id, id)))[0];
const teacher = async (fullName: string) =>
  (await db().select().from(staffMember).where(eq(staffMember.fullName, fullName)))[0];
const divisionNamed = async (name: string) => (await db().select().from(division).where(eq(division.name, name)))[0];
const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "ok" : r.error!.code);

/** A division made directly (the workflow has its own tests), tracked for clean-up. */
async function newDivision(over: { institutionId?: string; yearId?: string; grade?: string; capacity?: number } = {}) {
  const g = await gradeId(over.grade ?? "GRADE-7");
  const [{ programId }] = await db().select({ programId: grade.programId }).from(grade).where(eq(grade.id, g));
  const [d] = await db()
    .insert(division)
    .values({
      institutionId: over.institutionId ?? RLC,
      academicYearId: over.yearId ?? YEAR,
      programId,
      gradeId: g,
      name: `${TAG}-${divisions.length}`,
      capacity: over.capacity ?? 25,
    })
    .returning();
  divisions.push(d.id);
  return d;
}

/** A form submitted, confirmed and approved: its enrolment is Approved and has no division yet. */
async function approvedEnrolment(over: Record<string, unknown> = {}) {
  const id = await f.submit(over);
  await f.confirm(id);
  const r = await approveApplication(OFFICER, id);
  if (!r.ok) throw new Error(r.error.message);
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  return e;
}

describe("enrolment → division (data-model §5.4)", () => {
  it("a student sits only in a division of their own institution, year and grade", async () => {
    const e = await approvedEnrolment();
    expect(e.divisionId).toBeNull();
    const set = (d: string) => broken(db().update(enrolment).set({ divisionId: d }).where(eq(enrolment.id, e.id)));
    expect(await set((await newDivision({ grade: "GRADE-8" })).id)).toBe("enrolment_division_fk");
    expect(await set((await newDivision({ institutionId: RZG, grade: "KG-1" })).id)).toBe("enrolment_division_fk");
    expect(await set((await newDivision({ yearId: PREV_YEAR })).id)).toBe("enrolment_division_fk");
    expect(await set((await newDivision()).id)).toBe("");
  });
});

describe("saveStaffMembers (masters; requirements §5: class teachers are names without a login)", () => {
  it("adds, renames and switches off a centre's staff members, audited with the actor and reason unlock", async () => {
    const before = await lastLogId();
    expect(await saveStaffMembers(ADMIN, { institutionId: RZG, newMember: { name: ` ${TAG} Teacher ` } })).toEqual({
      ok: true,
    });
    const [m] = await db()
      .select()
      .from(staffMember)
      .where(eq(staffMember.fullName, `${TAG} Teacher`));
    staff.push(m.id);
    expect(m).toMatchObject({ institutionId: RZG, isActive: true });

    // the form posts every name and ticks only the active boxes: an unticked box switches the member off
    const renamed = `${TAG} Renamed`;
    expect(await saveStaffMembers(ADMIN, { institutionId: RZG, name: { [m.id]: renamed }, active: [] })).toEqual({
      ok: true,
    });
    expect(await member(m.id)).toMatchObject({ fullName: renamed, isActive: false });
    expect(await saveStaffMembers(ADMIN, { institutionId: RZG, name: { [m.id]: renamed }, active: [m.id] })).toEqual({
      ok: true,
    });
    expect((await member(m.id)).isActive).toBe(true);

    // saved through another centre's section, the member is not touched
    await saveStaffMembers(ADMIN, { institutionId: RLC, name: { [m.id]: "Moved" }, active: [] });
    expect(await member(m.id)).toMatchObject({ fullName: renamed, isActive: true, institutionId: RZG });

    const logs = await logsAfter(before, "staff_member");
    expect(logs.length).toBe(3); // the insert and two updates; the other centre's save changed nothing
    expect(logs.every((l) => l.actorUserId === ADMIN && l.reason === "unlock")).toBe(true);
  });

  it("refuses a blank name", async () => {
    await expect(
      saveStaffMembers(ADMIN, { institutionId: RZG, name: { [crypto.randomUUID()]: " " } }),
    ).rejects.toThrow();
  });
});

describe("createDivision and the division record (screen 8)", () => {
  it("creates a division with a class teacher of its centre; the record saves behind the switch", async () => {
    const fathima = await teacher("Ms. Fathima Noor");
    const g7 = await gradeId("GRADE-7");
    const before = await lastLogId();
    const r = await createDivision(COORD, {
      institutionId: RLC,
      academicYearId: YEAR,
      gradeId: g7,
      name: ` ${TAG}-A `,
      capacity: "25",
      classTeacherId: fathima.id,
    });
    expect(code(r)).toBe("ok");
    const d = await divisionNamed(`${TAG}-A`);
    divisions.push(d.id);
    expect(d).toMatchObject({ institutionId: RLC, academicYearId: YEAR, gradeId: g7, capacity: 25 });
    expect(d.classTeacherId).toBe(fathima.id);

    expect(await saveDivision(COORD, { id: d.id, capacity: "30", classTeacherId: "" })).toEqual({ ok: true });
    expect(await divisionNamed(`${TAG}-A`)).toMatchObject({ capacity: 30, classTeacherId: null });
    const logs = await logsAfter(before, "division");
    expect(logs.map((l) => l.action)).toEqual(["insert", "update"]);
    expect(logs.every((l) => l.actorUserId === COORD && l.reason === "unlock")).toBe(true);
  });

  it("refuses a teacher of another centre or switched off, a grade the centre does not run, a name in use", async () => {
    const g7 = await gradeId("GRADE-7");
    const base = { institutionId: RLC, academicYearId: YEAR, gradeId: g7, capacity: "25" };
    const sara = await teacher("Ms. Sara Ali"); // Raiz Global's
    const [off] = await db()
      .insert(staffMember)
      .values({ institutionId: RLC, fullName: `${TAG} Former`, isActive: false })
      .returning();
    staff.push(off.id);

    expect(code(await createDivision(COORD, { ...base, name: `${TAG}-B`, classTeacherId: sara.id }))).toBe("teacher");
    expect(code(await createDivision(COORD, { ...base, name: `${TAG}-B`, classTeacherId: off.id }))).toBe("teacher");
    expect(code(await createDivision(COORD, { ...base, name: `${TAG}-B`, gradeId: await gradeId("KG-1") }))).toBe(
      "grade_not_run",
    );
    expect(await divisionNamed(`${TAG}-B`)).toBeUndefined();

    const d = await newDivision();
    expect(code(await createDivision(COORD, { ...base, name: d.name }))).toBe("duplicate");
    expect(code(await saveDivision(COORD, { id: d.id, capacity: "25", classTeacherId: sara.id }))).toBe("teacher");
    expect(code(await saveDivision(COORD, { id: crypto.randomUUID(), capacity: "25", classTeacherId: "" }))).toBe(
      "not_found",
    );
    await expect(saveDivision(COORD, { id: d.id, capacity: "0", classTeacherId: "" })).rejects.toThrow();
  });

  it("keeps a class teacher who was switched off later when the record is saved again", async () => {
    const d = await newDivision();
    const [t] = await db()
      .insert(staffMember)
      .values({ institutionId: RLC, fullName: `${TAG} Leaving` })
      .returning();
    staff.push(t.id);
    expect(await saveDivision(COORD, { id: d.id, capacity: "25", classTeacherId: t.id })).toEqual({ ok: true });
    await db().update(staffMember).set({ isActive: false }).where(eq(staffMember.id, t.id));
    expect(await saveDivision(COORD, { id: d.id, capacity: "20", classTeacherId: t.id })).toEqual({ ok: true });
    expect(await divisionNamed(d.name)).toMatchObject({ capacity: 20, classTeacherId: t.id });
  });
});
