import "./setup";
import { and, eq, gt, inArray, max, sql, type SQL } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "@/lib/db/client";
import { dashboardData, listApplications, statusCounts } from "@/lib/db/applications";
import { divisionScreen } from "@/lib/db/divisions";
import { changeLog, division, enrolment, grade, staffMember } from "@/lib/db/schema";
import { approveApplication } from "@/lib/workflows/approve";
import { pgError } from "@/lib/workflows/form";
import { allocateDivision, createDivision, saveDivision } from "@/lib/workflows/divisions";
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
const enrolmentRow = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0];

/**
 * The backend that waits for `lock` (a pg_locks condition), once one does; null if none does within the time. No
 * timer to guess: a workflow that skips the lock never shows up here, however slow the machine.
 */
async function waiterFor(lock: SQL, ms = 10_000) {
  for (const until = Date.now() + ms; Date.now() < until;) {
    const [r] = await db().execute<{ pid: number }>(
      sql`select pid from pg_locks where not granted and ${lock} limit 1`,
    );
    if (r) return r.pid;
    await new Promise((res) => setTimeout(res, 20));
  }
  return null;
}

/**
 * Takes row locks in `first`, starts `during` and waits until it is blocked on them (null when it never is), then
 * runs `then` in the same transaction and commits. Returns whether `during` waited, and what it returned.
 */
async function whileHeld<T>(
  first: (tx: Tx) => Promise<unknown>,
  during: () => Promise<T>,
  then: (tx: Tx) => Promise<unknown>,
) {
  let release!: () => void;
  const released = new Promise<void>((r) => (release = r));
  let held!: () => void;
  const holding = new Promise<void>((r) => (held = r));
  const holder = db().transaction(async (tx) => {
    await first(tx);
    held();
    await released;
    await then(tx);
  });
  await holding;
  const result = during();
  const waited = await waiterFor(sql`locktype = 'transactionid'`); // a row lock is waited for on its holder's xid
  release();
  await holder;
  return { waited, result: await result };
}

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

describe("allocateDivision (data-model §6): one action enrols a cohort", () => {
  it("allocating two of three selected sets both Enrolled with the division and leaves the third Approved", async () => {
    const [a, b, c] = [await approvedEnrolment(), await approvedEnrolment(), await approvedEnrolment()];
    const d = await newDivision();
    const before = await lastLogId();
    const r = await allocateDivision(COORD, { divisionId: d.id, enrolment: [a.id, b.id] });
    expect(r).toMatchObject({ ok: true, message: `Allocated 2 to ${d.name}.` });
    expect(r.ok && r.warning).toBeFalsy();
    for (const e of [a, b])
      expect(await enrolmentRow(e.id)).toMatchObject({
        status: "enrolled",
        divisionId: d.id,
        allocatedBy: COORD,
        version: e.version + 1,
      });
    expect((await enrolmentRow(a.id)).allocatedAt).toBeInstanceOf(Date);
    expect(await enrolmentRow(c.id)).toMatchObject({ status: "approved", divisionId: null, allocatedBy: null });
    const logs = await logsAfter(before, "enrolment");
    expect(logs.length).toBe(2);
    expect(logs.every((l) => l.actorUserId === COORD && l.reason === "allocate")).toBe(true);
  });

  it("over capacity returns a warning and still allocates", async () => {
    const [a, b] = [await approvedEnrolment(), await approvedEnrolment()];
    const d = await newDivision({ capacity: 1 });
    const r = await allocateDivision(COORD, { divisionId: d.id, enrolment: [a.id, b.id] });
    expect(r.ok).toBe(true);
    expect(r.ok && r.warning).toBe(`${d.name} now has 2 students for 1 place.`);
    expect((await enrolmentRow(b.id)).status).toBe("enrolled");
  });

  it("a stale or mismatched selection writes nothing", async () => {
    const [a, b] = [await approvedEnrolment(), await approvedEnrolment()];
    const other = await approvedEnrolment({ gradeId: await gradeId("GRADE-8") });
    const d = await newDivision();
    await allocateDivision(COORD, { divisionId: d.id, enrolment: [a.id] });

    const allocate = (divisionId: string, ids: string[]) => allocateDivision(COORD, { divisionId, enrolment: ids });
    expect(code(await allocate(d.id, [a.id, b.id]))).toBe("stale");
    expect(code(await allocate(d.id, [b.id, crypto.randomUUID()]))).toBe("stale");
    expect(code(await allocate(d.id, [b.id, other.id]))).toBe("wrong_grade");
    expect(code(await allocate(crypto.randomUUID(), [b.id]))).toBe("not_found");
    expect(await enrolmentRow(b.id)).toMatchObject({ status: "approved", divisionId: null });
    expect(await enrolmentRow(other.id)).toMatchObject({ status: "approved", divisionId: null });
    await expect(allocate(d.id, [])).rejects.toThrow();
  });

  it("locks the enrolments: a student allocated meanwhile by someone else is refused, not moved", async () => {
    const a = await approvedEnrolment();
    const [mine, theirs] = [await newDivision(), await newDivision()];
    const { waited, result } = await whileHeld(
      (tx) => tx.select().from(enrolment).where(eq(enrolment.id, a.id)).for("update"),
      () => allocateDivision(COORD, { divisionId: mine.id, enrolment: [a.id] }),
      (tx) => tx.update(enrolment).set({ status: "enrolled", divisionId: theirs.id }).where(eq(enrolment.id, a.id)),
    );
    expect(waited).not.toBeNull();
    expect(code(result)).toBe("stale");
    expect((await enrolmentRow(a.id)).divisionId).toBe(theirs.id);
  });

  it("locks the division: the capacity count includes an allocation that committed meanwhile", async () => {
    const [a, b] = [await approvedEnrolment(), await approvedEnrolment()];
    const d = await newDivision({ capacity: 1 });
    // NO KEY UPDATE: an allocation's FK check does not wait on it (it would on FOR UPDATE); only the division lock does
    const { waited, result } = await whileHeld(
      (tx) => tx.select().from(division).where(eq(division.id, d.id)).for("no key update"),
      () => allocateDivision(COORD, { divisionId: d.id, enrolment: [a.id] }),
      (tx) => tx.update(enrolment).set({ status: "enrolled", divisionId: d.id }).where(eq(enrolment.id, b.id)),
    );
    expect(waited).not.toBeNull();
    expect(result.ok && result.warning).toBe(`${d.name} now has 2 students for 1 place.`);
  });
});

describe("divisionScreen (screen 8): scoped to the user's institutions", () => {
  const coordinatorOf = (...institutionIds: string[]) => ({
    id: COORD,
    role: "academic_coordinator" as const,
    isActive: true,
    institutionIds,
  });

  it("a coordinator assigned to Raiz Global cannot see Raiz Learning Centre divisions", async () => {
    const lc = await newDivision();
    const s = await divisionScreen(coordinatorOf(RZG), { institutionId: RLC, gradeId: lc.gradeId, divisionId: lc.id });
    expect(s.institutions.map((i) => i.id)).toEqual([RZG]);
    expect(s.institution?.id).toBe(RZG);
    expect(s.grade?.id).not.toBe(lc.gradeId);
    expect(s.divisions.map((d) => d.id)).not.toContain(lc.id);
    expect(s.division?.id).not.toBe(lc.id);
  });

  it("lists the divisions with their allocated count, the approved-no-division queue and the roll", async () => {
    const a = await approvedEnrolment({ studentName: `${TAG} Zara` });
    const b = await approvedEnrolment({ studentName: `${TAG} Adam` });
    const c = await approvedEnrolment();
    const d = await newDivision({ capacity: 2 });
    await allocateDivision(COORD, { divisionId: d.id, enrolment: [a.id, b.id] });
    const s = await divisionScreen(coordinatorOf(RLC), { gradeId: d.gradeId, divisionId: d.id });
    expect(s.year?.id).toBe(YEAR);
    expect(s.divisions.find((x) => x.id === d.id)).toMatchObject({ allocated: 2, capacity: 2, teacher: null });
    expect(s.queue.map((q) => q.id)).toContain(c.id);
    expect(s.queue.map((q) => q.id)).not.toContain(a.id);
    expect(s.roll.map((r) => [r.roll, r.name, r.cards])).toEqual([
      [1, `${TAG} Adam`, "photo_pending"],
      [2, `${TAG} Zara`, "photo_pending"],
    ]);
    expect(s.teachers.map((t) => t.fullName)).toContain("Ms. Fathima Noor");
  });
});

describe("counters and tabs follow the enrolment (roadmap M7)", () => {
  it("an allocated form moves from Approved · awaiting division to Enrolled", async () => {
    const officer = { id: OFFICER, role: "admission_officer" as const, isActive: true, institutionIds: [RLC] };
    const e = await approvedEnrolment();
    const d = await newDivision();
    const ids = async (status: "approved" | "enrolled") =>
      (await listApplications(officer, { status })).map((r) => r.id);
    const before = await statusCounts(officer);
    expect(await ids("approved")).toContain(e.applicationId);

    await allocateDivision(COORD, { divisionId: d.id, enrolment: [e.id] });
    const after = await statusCounts(officer);
    expect(after.approved).toBe(before.approved - 1);
    expect(after.enrolled).toBe(before.enrolled + 1);
    expect(after.all).toBe(before.all);
    expect(await ids("approved")).not.toContain(e.applicationId);
    expect(await ids("enrolled")).toContain(e.applicationId);
    const [row] = (await listApplications(officer, { status: "enrolled" })).filter((r) => r.id === e.applicationId);
    expect(row).toMatchObject({ status: "approved", listStatus: "enrolled" });
    expect((await dashboardData(officer))?.counts).toEqual(after);
  });
});
