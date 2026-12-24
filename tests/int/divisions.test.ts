import "./setup";
import { rolesFor } from "./users";
import { and, asc, desc, eq, gt, inArray, isNull, max, sql, type SQL } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "@/lib/db/client";
import { today } from "@/lib/db/applications";
import { listApplications, statusCounts } from "@/lib/db/applications";
import { dashboardData } from "@/lib/db/dashboard";
import { allocationQueue, classList, divisionScreen } from "@/lib/db/divisions";
import { getReview } from "@/lib/db/review";
import {
  academicYear,
  changeLog,
  division,
  document,
  enrolment,
  grade,
  staffAccess,
  staffEmployment,
  staffMember,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import type { CardSnapshot } from "@/lib/documents/cards";
import { inScope, refreshDocumentsIn } from "@/lib/documents/refresh";
import { approveApplication } from "@/lib/workflows/approve";
import {
  allocateDivision,
  createDivision,
  lockDivisionNames,
  removeDivision,
  saveDivision,
} from "@/lib/workflows/divisions";
import { changeStatus } from "@/lib/workflows/students";
import { saveStaffMembers } from "@/lib/workflows/masters";
import { dropLogins, insertStaff, personOf, teacherAt } from "./staff";
import {
  broken,
  fixtures,
  gradeId,
  OFFICER,
  OLD_YEAR,
  RLC,
  RZG,
  waiterFor,
  YEAR,
  YEAR_RZG,
  yearOf,
  dropDivisions,
} from "./forms";

const TAG = `m7div-${Date.now()}`;
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COORD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // Raiz Learning Centre coordinator
const f = fixtures(TAG);
const divisions: string[] = [];
const staff: string[] = [];
const logins: string[] = [];
afterAll(async () => {
  await f.cleanup(); // enrolments first: they reference the divisions
  if (divisions.length) await dropDivisions(divisions);
  await dropLogins(logins); // before the people: a login takes its roles with it
  if (!staff.length) return;
  await db().delete(staffEmployment).where(inArray(staffEmployment.staffId, staff));
  await db().delete(staffMember).where(inArray(staffMember.id, staff));
});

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
    .where(and(gt(changeLog.id, id), eq(changeLog.tableName, table)))
    .orderBy(asc(changeLog.id));
/** A class teacher's name as Masters keeps it: a person, and where they are. */
const member = async (id: string) =>
  (
    await db()
      .select({
        fullName: staffMember.fullName,
        isActive: staffEmployment.isActive,
        institutionId: staffEmployment.institutionId,
      })
      .from(staffMember)
      .innerJoin(staffEmployment, eq(staffEmployment.staffId, staffMember.id))
      .where(eq(staffMember.id, id))
  )[0];
/** A bare name, as Masters kept names before HR: it holds no role, so no class may name it. */
const named = async (fullName: string) => {
  const id = await withActor(ADMIN, "test", (tx) => insertStaff(tx, { institutionId: RLC, fullName }));
  const person = await personOf(id);
  staff.push(person);
  return person;
};
/** A person holding the Teacher role at these institutions (the first employs them): who a class may name. */
const teacher = async (fullName: string, ...at: string[]) => {
  const t = await teacherAt(fullName, ...(at.length ? at : [RLC]));
  staff.push(t.person);
  logins.push(t.userId);
  return t.person;
};
const divisionNamed = async (name: string) =>
  (
    await db()
      .select()
      .from(division)
      .where(and(eq(division.name, name), isNull(division.removedAt)))
  )[0];
const userOf = async (person: string) =>
  (await db().select({ u: staffMember.userId }).from(staffMember).where(eq(staffMember.id, person)))[0].u;
const divisionById = async (id: string) => (await db().select().from(division).where(eq(division.id, id)))[0];
const yearStart = async (id: string) =>
  (await db().select({ s: academicYear.startDate }).from(academicYear).where(eq(academicYear.id, id)))[0].s;
const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "ok" : r.error!.code);
const enrolmentRow = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0];

/**
 * Takes row locks in `first`, starts `during` and waits until it is blocked on them (null when it never is), then
 * runs `then` in the same transaction and commits. Returns whether `during` waited, and what it returned.
 */
async function whileHeld<T>(
  first: (tx: Tx) => Promise<unknown>,
  during: () => Promise<T>,
  then: (tx: Tx) => Promise<unknown>,
  lock: SQL = sql`locktype = 'transactionid'`, // a row lock is waited for on its holder's xid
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
  const waited = await waiterFor(lock);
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
      academicYearId: over.yearId ?? yearOf(over.institutionId ?? RLC),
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
    expect(await set((await newDivision({ yearId: OLD_YEAR })).id)).toBe("enrolment_division_fk");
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
    expect(await member(m.id)).toMatchObject({ institutionId: RZG, isActive: true });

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

    // the name's insert and its change, its place's insert, off and on; the other centre's save changed nothing
    const [people, places] = [await logsAfter(before, "staff_member"), await logsAfter(before, "staff_employment")];
    expect([people.length, places.length]).toEqual([2, 3]);
    expect([...people, ...places].every((l) => l.actorUserId === ADMIN && l.reason === "unlock")).toBe(true);
  });

  it("refuses a blank name", async () => {
    await expect(
      saveStaffMembers(ADMIN, { institutionId: RZG, name: { [crypto.randomUUID()]: " " } }),
    ).rejects.toThrow();
  });
});

describe("createDivision and the division record (screen 8)", () => {
  it("creates a division with a class teacher of its centre; the record saves behind the switch", async () => {
    const fathima = await teacher(`${TAG} Fathima`);
    const g7 = await gradeId("GRADE-7");
    const before = await lastLogId();
    const r = await createDivision(COORD, {
      institutionId: RLC,
      academicYearId: YEAR,
      gradeId: g7,
      name: ` ${TAG}-A `,
      capacity: "25",
      classTeacherId: fathima,
    });
    expect(code(r)).toBe("ok");
    const d = await divisionNamed(`${TAG}-A`);
    divisions.push(d.id);
    expect(d).toMatchObject({ institutionId: RLC, academicYearId: YEAR, gradeId: g7, capacity: 25 });
    expect(d.classTeacherId).toBe(fathima);

    expect(await saveDivision(COORD, { id: d.id, name: d.name, capacity: "30", classTeacherId: "" })).toEqual({
      ok: true,
    });
    expect(await divisionNamed(`${TAG}-A`)).toMatchObject({ capacity: 30, classTeacherId: null });
    const logs = await logsAfter(before, "division");
    expect(logs.map((l) => l.action)).toEqual(["insert", "update"]);
    expect(logs.every((l) => l.actorUserId === COORD && l.reason === "unlock")).toBe(true);
  });

  it("refuses a teacher of another centre or switched off, a grade the centre does not run, a name in use", async () => {
    const g7 = await gradeId("GRADE-7");
    const base = { institutionId: RLC, academicYearId: YEAR, gradeId: g7, capacity: "25" };
    const sara = await teacher(`${TAG} Sara`, RZG); // Raiz Global's
    const bare = await named(`${TAG} Bare name`); // no login, no role

    expect(code(await createDivision(COORD, { ...base, name: `${TAG}-B`, classTeacherId: sara }))).toBe("teacher");
    expect(code(await createDivision(COORD, { ...base, name: `${TAG}-B`, classTeacherId: bare }))).toBe("teacher");
    expect(code(await createDivision(COORD, { ...base, name: `${TAG}-B`, gradeId: await gradeId("KG-1") }))).toBe(
      "grade_not_run",
    );
    expect(await divisionNamed(`${TAG}-B`)).toBeUndefined();

    const g9 = await gradeId("GRADE-9"); // switched off for a moment: a crafted id for it is refused
    await db().update(grade).set({ isActive: false }).where(eq(grade.id, g9));
    try {
      expect(code(await createDivision(COORD, { ...base, name: `${TAG}-B`, gradeId: g9 }))).toBe("grade_not_run");
    } finally {
      await db().update(grade).set({ isActive: true }).where(eq(grade.id, g9));
    }

    const d = await newDivision();
    expect(code(await createDivision(COORD, { ...base, name: d.name }))).toBe("duplicate");
    expect(code(await createDivision(COORD, { ...base, name: d.name.toUpperCase() }))).toBe("duplicate");
    expect(code(await saveDivision(COORD, { id: d.id, name: d.name, capacity: "25", classTeacherId: sara }))).toBe(
      "teacher",
    );
    expect(
      code(await saveDivision(COORD, { id: crypto.randomUUID(), name: "X", capacity: "25", classTeacherId: "" })),
    ).toBe("not_found");
    await expect(saveDivision(COORD, { id: d.id, name: d.name, capacity: "0", classTeacherId: "" })).rejects.toThrow();
  });

  it("keeps a class teacher who lost the role later when the record is saved again", async () => {
    const d = await newDivision();
    const t = await teacher(`${TAG} Leaving`);
    expect(await saveDivision(COORD, { id: d.id, name: d.name, capacity: "25", classTeacherId: t })).toEqual({
      ok: true,
    });
    await db()
      .delete(staffAccess)
      .where(eq(staffAccess.userId, (await userOf(t))!)); // the role goes; the class stays
    expect(await saveDivision(COORD, { id: d.id, name: d.name, capacity: "20", classTeacherId: t })).toEqual({
      ok: true,
    });
    expect(await divisionNamed(d.name)).toMatchObject({ capacity: 20, classTeacherId: t });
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

describe("the class list (the owner, 8 Dec 2026): each student with the father, the mother and their mobiles", () => {
  it("prints both parents and their mobiles; a parent or a mobile not on record is empty", async () => {
    const both = await approvedEnrolment({
      studentName: `${TAG} List Adam`,
      fatherMobile: "+971 50 000 0001",
      motherMobile: "+971 50 000 0002",
    });
    const one = await approvedEnrolment({ studentName: `${TAG} List Zara`, motherName: "" });
    const d = await newDivision();
    await allocateDivision(COORD, { divisionId: d.id, enrolment: [both.id, one.id] });
    const list = await classList(d.id);
    expect(list).toMatchObject({ name: d.name, grade: "GRADE-7", institutionId: RLC });
    expect(list!.roll.map((r) => [r.roll, r.name, r.father, r.fatherMobile, r.mother, r.motherMobile])).toEqual([
      [1, `${TAG} List Adam`, "Fictional Father", "+971500000001", "Fictional Mother", "+971500000002"], // as stored
      [2, `${TAG} List Zara`, "Fictional Father", null, null, null],
    ]);
  });
});

describe("removeDivision (the owner, 8 Dec 2026): only while no student is in it", () => {
  it("removes an empty division and its class teacher, audited with who removed it", async () => {
    const d = await newDivision();
    await saveDivision(COORD, { id: d.id, name: d.name, capacity: "25", classTeacherId: await teacher(`${TAG} Gone`) });
    const before = await lastLogId();
    expect(await removeDivision(COORD, { id: d.id })).toEqual({ ok: true, message: `Division ${d.name} removed.` });
    expect(await divisionNamed(d.name)).toBeUndefined();
    expect(await divisionById(d.id)).toMatchObject({ removedBy: COORD, classTeacherId: null, classTeacherSince: null });
    const logs = await logsAfter(before, "division");
    expect(logs.map((l) => [l.action, l.rowId, l.actorUserId, l.reason])).toEqual([["update", d.id, COORD, "remove"]]);
    expect((logs[0].old as { name: string }).name).toBe(d.name); // the row as it was is kept in the log
    expect(code(await removeDivision(COORD, { id: d.id }))).toBe("not_found"); // already gone
  });

  it("refuses a division with an enrolled student, and still when that student has withdrawn", async () => {
    const e = await approvedEnrolment();
    const d = await newDivision();
    await allocateDivision(COORD, { divisionId: d.id, enrolment: [e.id] });
    const refused = {
      ok: false,
      error: {
        code: "has_students",
        message: `Division ${d.name} has students, enrolled or withdrawn. A division is removed only while no student is in it.`,
      },
    };
    expect(await removeDivision(COORD, { id: d.id })).toEqual(refused);
    const r = await changeStatus(ADMIN, {
      id: e.id,
      version: (await enrolmentRow(e.id)).version,
      status: "withdrawn",
      effectiveDate: "2027-05-01",
      reason: "Family moved abroad",
    });
    expect(code(r)).toBe("ok");
    expect(await enrolmentRow(e.id)).toMatchObject({ status: "withdrawn", divisionId: d.id });
    const before = await lastLogId();
    expect(await removeDivision(COORD, { id: d.id })).toEqual(refused);
    expect((await divisionNamed(d.name)).id).toBe(d.id);
    expect(await logsAfter(before, "division")).toEqual([]);
  });

  it("waits for an allocation into it that is under way, then is refused", async () => {
    const e = await approvedEnrolment();
    const d = await newDivision();
    const { waited, result } = await whileHeld(
      (tx) => tx.select().from(division).where(eq(division.id, d.id)).for("update"),
      () => removeDivision(COORD, { id: d.id }),
      (tx) => tx.update(enrolment).set({ divisionId: d.id, status: "enrolled" }).where(eq(enrolment.id, e.id)),
    );
    expect(waited).not.toBeNull();
    expect(code(result)).toBe("has_students");
  });
});

describe("a division is removed, not deleted (decision 5)", () => {
  const coordOf = (...institutionIds: string[]) => ({
    id: COORD,
    ...rolesFor("academic_coordinator", institutionIds),
    isActive: true,
    institutionIds,
  });

  it("keeps the row marked removed, refuses a DELETE, and shows it on no list", async () => {
    await approvedEnrolment(); // waits for a division, so the queue offers this grade's
    const offered = async () => (await allocationQueue(coordOf(RLC))).rows.flatMap((r) => r.divisions.map((x) => x.id));
    const d = await newDivision();
    expect(await offered()).toContain(d.id);
    expect(await removeDivision(COORD, { id: d.id })).toMatchObject({ ok: true });
    const row = await divisionById(d.id);
    expect(row.removedAt).toBeInstanceOf(Date);
    expect(row.removedBy).toBe(COORD);
    await expect(db().delete(division).where(eq(division.id, d.id))).rejects.toMatchObject({
      cause: { message: "division rows are kept: a correction is a new row" },
    });
    expect(await divisionById(d.id)).toBeDefined();

    const screen = await divisionScreen(coordOf(RLC), { gradeId: d.gradeId });
    expect(screen.divisions.map((x) => x.id)).not.toContain(d.id);
    expect(await offered()).not.toContain(d.id);
    expect(await classList(d.id)).toBeNull();
    // nothing acts on it any more
    expect(code(await saveDivision(COORD, { id: d.id, name: d.name, capacity: "30", classTeacherId: "" }))).toBe(
      "not_found",
    );
    expect(code(await allocateDivision(COORD, { divisionId: d.id, enrolment: [crypto.randomUUID()] }))).toBe(
      "not_found",
    );
    expect(code(await removeDivision(COORD, { id: d.id }))).toBe("not_found");
  });

  it("frees the name for a new division", async () => {
    const d = await newDivision();
    await removeDivision(COORD, { id: d.id });
    const again = await createDivision(COORD, {
      institutionId: RLC,
      academicYearId: YEAR,
      gradeId: d.gradeId,
      name: d.name,
      capacity: "25",
    });
    expect(code(again)).toBe("ok");
    const rows = await db().select().from(division).where(eq(division.name, d.name));
    divisions.push(...rows.map((r) => r.id));
    expect(rows.map((r) => r.removedAt === null).sort()).toEqual([false, true]);
    // two live divisions of one name are still refused
    expect(code(await createDivision(COORD, { institutionId: RLC, academicYearId: YEAR, gradeId: d.gradeId, name: d.name, capacity: "25" }))).toBe("duplicate"); // prettier-ignore
  });
});

describe("one class per teacher a year, from the Teacher role (B9; decisions 4 and 15)", () => {
  const place = async (institutionId: string, year: string, grade: string, name: string, classTeacherId: string) => {
    const r = await createDivision(COORD, {
      institutionId,
      academicYearId: year,
      gradeId: await gradeId(grade),
      name: `${TAG}-${name}`,
      capacity: "25",
      classTeacherId,
    });
    const d = await divisionNamed(`${TAG}-${name}`);
    if (d) divisions.push(d.id);
    return r;
  };

  it("refuses a second class in a year at an institution, naming the first; next year and the other centre are free", async () => {
    const t = await teacher(`${TAG} Both`, RLC, RZG);
    expect(code(await place(RLC, YEAR, "GRADE-7", "T1", t))).toBe("ok");
    const first = (await divisionNamed(`${TAG}-T1`))!;
    const message = `${TAG} Both is already the class teacher of ${first.name}.`;
    const refused = { ok: false, error: { code: "teacher_busy", message, fields: { classTeacherId: message } } };
    expect(await place(RLC, YEAR, "GRADE-8", "T2", t)).toEqual(refused);
    expect(await divisionNamed(`${TAG}-T2`)).toBeUndefined();
    const other = await newDivision();
    expect(await saveDivision(COORD, { id: other.id, name: other.name, capacity: "25", classTeacherId: t })).toEqual(
      refused,
    );
    expect((await divisionById(other.id)).classTeacherId).toBeNull();

    expect(code(await place(RLC, OLD_YEAR, "GRADE-7", "T3", t))).toBe("ok"); // another year
    expect(code(await place(RZG, YEAR_RZG, "KG-1", "T4", t))).toBe("ok"); // the other institution
    // the class itself saves with its teacher; once it is removed the teacher is free for another
    expect(code(await saveDivision(COORD, { id: first.id, name: first.name, capacity: "30", classTeacherId: t }))).toBe(
      "ok",
    );
    await removeDivision(COORD, { id: first.id });
    expect(code(await place(RLC, YEAR, "GRADE-8", "T5", t))).toBe("ok");
  });

  it("lets only one of two saves at the same moment name the teacher", async () => {
    const t = await teacher(`${TAG} Twice`);
    const [a, b] = [await newDivision(), await newDivision()];
    const save = (d: { id: string; name: string }) =>
      saveDivision(COORD, { id: d.id, name: d.name, capacity: "25", classTeacherId: t });
    const results = await Promise.all([save(a), save(b)]);
    expect(results.map(code).sort()).toEqual(["ok", "teacher_busy"]);
    // the lock answered, not the index: its refusal names the class the first save gave the teacher
    const refused = results.flatMap((r) => (r.ok ? [] : [r.error.message]));
    expect([a.name, b.name].some((n) => refused[0]?.endsWith(`is already the class teacher of ${n}.`))).toBe(true);
    const held = await db().select().from(division).where(eq(division.classTeacherId, t));
    expect(held.length).toBe(1);
  });

  it("waits for a leaving that holds the person, then finds the role gone: one lock order, no deadlock", async () => {
    const t = await teacher(`${TAG} Leaving`);
    const [{ userId }] = await db()
      .select({ userId: staffMember.userId })
      .from(staffMember)
      .where(eq(staffMember.id, t));
    const d = await newDivision();
    // as HR's leaving: `lockStaff` holds the person, then `endRoles` takes the role. Naming the role first deadlocked.
    const { waited, result } = await whileHeld(
      (tx) => tx.select().from(staffMember).where(eq(staffMember.id, t)).for("update"),
      () => saveDivision(COORD, { id: d.id, name: d.name, capacity: "25", classTeacherId: t }),
      (tx) => tx.delete(staffAccess).where(and(eq(staffAccess.userId, userId!), eq(staffAccess.role, "teacher"))),
    );
    expect(waited).not.toBeNull();
    expect(code(result)).toBe("teacher");
    const [after] = await db().select().from(division).where(eq(division.id, d.id));
    expect(after.classTeacherId).toBeNull();
  });

  it("is kept by the database too", async () => {
    const t = await teacher(`${TAG} Index`);
    const [a, b] = [await newDivision(), await newDivision()];
    const since = { classTeacherId: t, classTeacherSince: "2027-04-01" };
    await db().update(division).set(since).where(eq(division.id, a.id));
    expect(await broken(db().update(division).set(since).where(eq(division.id, b.id)))).toBe("division_teacher_year");
    expect(await broken(db().update(division).set({ classTeacherId: null }).where(eq(division.id, a.id)))).toBe("division_teacher_since"); // prettier-ignore
  });

  it("names only a person who holds the Teacher role there", async () => {
    const bare = await named(`${TAG} No role`);
    const d = await newDivision();
    expect(code(await saveDivision(COORD, { id: d.id, name: d.name, capacity: "25", classTeacherId: bare }))).toBe(
      "teacher",
    );
    const lc = await teacher(`${TAG} Only here`, RLC);
    expect(code(await place(RZG, YEAR_RZG, "KG-1", "T6", lc))).toBe("teacher"); // the role is at the other institution
    expect(await divisionNamed(`${TAG}-T6`)).toBeUndefined();
  });
});

describe("class teacher since (DR-71)", () => {
  const expectedSince = async (year: string) => {
    const start = await yearStart(year);
    return start > today() ? start : today(); // the year's first day when it is still to come
  };

  it("is set when a teacher is named or changed, kept when only the capacity changes, emptied with the teacher", async () => {
    const [t1, t2] = [await teacher(`${TAG} First`), await teacher(`${TAG} Second`)];
    const d = await newDivision();
    const save = (classTeacherId: string, capacity = "25") =>
      saveDivision(COORD, { id: d.id, name: d.name, capacity, classTeacherId });
    expect(await divisionById(d.id)).toMatchObject({ classTeacherId: null, classTeacherSince: null });

    expect(code(await save(t1))).toBe("ok");
    expect((await divisionById(d.id)).classTeacherSince).toBe(await expectedSince(YEAR));
    await db().update(division).set({ classTeacherSince: "2027-01-02" }).where(eq(division.id, d.id));
    expect(code(await save(t1, "30"))).toBe("ok"); // the same teacher: unchanged
    expect(await divisionById(d.id)).toMatchObject({ capacity: 30, classTeacherSince: "2027-01-02" });
    expect(code(await save(t2, "30"))).toBe("ok"); // a change of teacher: a new date
    expect((await divisionById(d.id)).classTeacherSince).toBe(await expectedSince(YEAR));
    expect(code(await save("", "30"))).toBe("ok");
    expect(await divisionById(d.id)).toMatchObject({ classTeacherId: null, classTeacherSince: null });
  });

  it("is the year's first day for a class of a year still to come, and today for a year under way", async () => {
    const t = await teacher(`${TAG} Later`);
    const [past, next] = [await newDivision({ yearId: OLD_YEAR }), await newDivision()];
    for (const d of [past, next])
      expect(code(await saveDivision(COORD, { id: d.id, name: d.name, capacity: "25", classTeacherId: t }))).toBe("ok");
    expect((await divisionById(past.id)).classTeacherSince).toBe(today()); // a year that began long ago
    expect((await divisionById(next.id)).classTeacherSince).toBe(await expectedSince(YEAR));
    const created = await createDivision(COORD, { institutionId: RLC, academicYearId: YEAR, gradeId: next.gradeId, name: `${TAG}-S`, capacity: "25", classTeacherId: await teacher(`${TAG} Created`) }); // prettier-ignore
    expect(code(created)).toBe("ok");
    const c = (await divisionNamed(`${TAG}-S`))!;
    divisions.push(c.id);
    expect(c.classTeacherSince).toBe(await expectedSince(YEAR));
  });
});

describe("renames that overlap (Codex, PR #43)", () => {
  it("a save from a page opened before a rename waits for it, and the cards follow the name that wins", async () => {
    const d = await newDivision();
    const e = await approvedEnrolment();
    await allocateDivision(COORD, { divisionId: d.id, enrolment: [e.id] });
    const { waited, result } = await whileHeld(
      async (tx) => {
        // a rename committing meanwhile, with its cards
        await tx
          .update(division)
          .set({ name: `${TAG}-renamed` })
          .where(eq(division.id, d.id));
        await refreshDocumentsIn(tx, inScope.division(d.id), "change");
      },
      () => saveDivision(COORD, { id: d.id, name: d.name, capacity: "25", classTeacherId: "" }),
      async () => undefined,
    );
    expect(waited).not.toBeNull();
    expect(result).toEqual({ ok: true });
    expect((await divisionNamed(d.name)).id).toBe(d.id); // the later save's name wins
    const [card] = await db()
      .select()
      .from(document)
      .where(and(eq(document.enrolmentId, e.id), eq(document.kind, "id_card")))
      .orderBy(desc(document.version))
      .limit(1);
    const printed = (card.snapshot as CardSnapshot).rows.find((r) => r.label === "Grade · division")?.value;
    expect(printed).toBe(`GRADE-7 · ${d.name}`);
  });

  it("two divisions renamed at once to one name in other letter cases: the second waits and is refused", async () => {
    const a = await newDivision();
    const b = await newDivision();
    const name = `${TAG}-Same`;
    const key = `division_name:${RLC}:${YEAR}:${a.gradeId}`; // lockDivisionNames' key; its low 32 bits are the objid
    const { waited, result } = await whileHeld(
      async (tx) => {
        await lockDivisionNames(tx, a); // as a rename of the grade's other division would
        await tx.update(division).set({ name }).where(eq(division.id, a.id));
      },
      () => saveDivision(COORD, { id: b.id, name: name.toLowerCase(), capacity: "25", classTeacherId: "" }),
      async () => undefined,
      sql`locktype = 'advisory' and objid::bigint = (hashtext(${key})::bigint & 4294967295)`,
    );
    expect(waited).not.toBeNull();
    expect(code(result)).toBe("duplicate");
    expect((await db().select().from(division).where(eq(division.id, b.id)))[0].name).toBe(b.name);
  });
});

describe("divisionScreen (screen 8): scoped to the user's institutions", () => {
  const coordinatorOf = (...institutionIds: string[]) => ({
    id: COORD,
    ...rolesFor("academic_coordinator", institutionIds),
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

  it("opens a class of a year that is not on the list by its link, never another one's record in its place", async () => {
    const shown = await newDivision(); // the first of the list
    const [before] = await db().execute<{ id: string }>(
      sql`select id from academic_year where institution_id = ${RLC} and label = '2025-2026'`,
    );
    const old = await newDivision({ yearId: before!.id });
    const pick = { institutionId: RLC, gradeId: old.gradeId, divisionId: old.id };
    const s = await divisionScreen(coordinatorOf(RLC), pick);
    expect([s.division?.id, s.division?.year, s.unlisted]).toEqual([old.id, "2025-2026", true]);
    expect(s.divisions.map((d) => d.id)).toContain(shown.id);
    expect(s.divisions.map((d) => d.id)).not.toContain(old.id);
    const other = await divisionScreen(coordinatorOf(RZG), pick);
    expect(other.division?.id).not.toBe(old.id);
    for (const divisionId of ["nope", shown.id])
      expect((await divisionScreen(coordinatorOf(RLC), { ...pick, divisionId })).unlisted).toBe(false);
  });

  it("lists the divisions with their allocated count, the approved-no-division queue and the roll", async () => {
    const a = await approvedEnrolment({ studentName: `${TAG} Zara` });
    const b = await approvedEnrolment({ studentName: `${TAG} Adam` });
    const c = await approvedEnrolment();
    const d = await newDivision({ capacity: 2 });
    await teacher(`${TAG} Listed`);
    await named(`${TAG} Unlisted`); // a bare name holds no role
    await allocateDivision(COORD, { divisionId: d.id, enrolment: [a.id, b.id] });
    const s = await divisionScreen(coordinatorOf(RLC), { gradeId: d.gradeId, divisionId: d.id });
    expect(s.years).toEqual(["2027-2028"]);
    expect(s.divisions.find((x) => x.id === d.id)).toMatchObject({ allocated: 2, capacity: 2, teacher: null });
    expect(s.queue.map((q) => q.id)).toContain(c.id);
    expect(s.queue.map((q) => q.id)).not.toContain(a.id);
    expect(s.roll.map((r) => [r.roll, r.name, r.cards])).toEqual([
      [1, `${TAG} Adam`, "photo_pending"],
      [2, `${TAG} Zara`, "photo_pending"],
    ]);
    expect(s.teachers.map((t) => t.fullName)).toContain(`${TAG} Listed`);
    expect(s.teachers.map((t) => t.fullName)).not.toContain(`${TAG} Unlisted`);
  });

  it("All grades (owner, 7 Dec 2026): every grade's divisions with their grade; no queue and no grade", async () => {
    const g7 = await newDivision();
    const g8 = await newDivision({ grade: "GRADE-8" });
    await approvedEnrolment();
    const s = await divisionScreen(coordinatorOf(RLC), { gradeId: "all", divisionId: g8.id });
    expect(s.allGrades).toBe(true);
    expect(s.grade).toBeNull();
    expect(s.queue).toEqual([]);
    const listed = s.divisions.filter((d) => d.id === g7.id || d.id === g8.id).map((d) => [d.grade, d.institution]);
    expect(listed).toEqual([
      ["GRADE-7", "Raiz Learning Centre"],
      ["GRADE-8", "Raiz Learning Centre"],
    ]);
    expect(s.division?.id).toBe(g8.id);
  });

  it("All institutions: both centres for a coordinator of both, the record's teachers its own centre's; ignored for one", async () => {
    const lc = await newDivision();
    await teacher(`${TAG} At RLC`);
    const rg = await newDivision({ institutionId: RZG, grade: "KG-1" });
    const both = await divisionScreen(coordinatorOf(RZG, RLC), { institutionId: "all", divisionId: rg.id });
    expect([both.allInstitutions, both.allGrades, both.institution]).toEqual([true, true, null]);
    expect(both.divisions.map((d) => d.id)).toEqual(expect.arrayContaining([lc.id, rg.id]));
    expect(both.division?.id).toBe(rg.id);
    expect(both.teachers.map((t) => t.fullName)).not.toContain(`${TAG} At RLC`); // a Raiz Learning Centre teacher
    expect(both.queue).toEqual([]);

    const one = await divisionScreen(coordinatorOf(RLC), { institutionId: "all", divisionId: rg.id });
    expect(one.allInstitutions).toBe(false);
    expect(one.institution?.id).toBe(RLC);
    expect(one.divisions.map((d) => d.id)).not.toContain(rg.id);
  });
});

describe("allocationQueue (owner, 23 Nov 2026): every grade's waiting students on one list", () => {
  const coordinatorOf = (...institutionIds: string[]) => ({
    id: COORD,
    ...rolesFor("academic_coordinator", institutionIds),
    isActive: true,
    institutionIds,
  });

  it("lists approved students without a division, each with its own grade's divisions; scoped to the user", async () => {
    const waiting = await approvedEnrolment({ studentName: `${TAG} Queue Waits` });
    const placed = await approvedEnrolment({ studentName: `${TAG} Queue Placed` });
    const d = await newDivision({ capacity: 3 });
    await allocateDivision(COORD, { divisionId: d.id, enrolment: [placed.id] });

    const q = await allocationQueue(coordinatorOf(RLC));
    expect(q.years).toEqual(["2027-2028"]);
    const ids = q.rows.map((r) => r.id);
    expect(ids).toContain(waiting.id);
    expect(ids).not.toContain(placed.id); // Enrolled now
    const row = q.rows.find((r) => r.id === waiting.id)!;
    expect(row).toMatchObject({ name: `${TAG} Queue Waits`, institutionId: RLC });
    expect(row.divisions.find((x) => x.id === d.id)).toMatchObject({ allocated: 1, capacity: 3 });
    expect(row.divisions.every((x) => x.gradeId === row.gradeId && x.institutionId === RLC)).toBe(true);

    expect((await allocationQueue(coordinatorOf(RZG))).rows.map((r) => r.id)).not.toContain(waiting.id);
  });
});

describe("counters and tabs follow the enrolment (roadmap M7)", () => {
  it("an allocated form moves from Approved · awaiting division to Enrolled", async () => {
    const officer = { id: OFFICER, ...rolesFor("admission_officer", [RLC]), isActive: true, institutionIds: [RLC] };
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
    expect((await getReview(e.applicationId!))?.listStatus).toBe("enrolled"); // screen 5's status pill
    expect((await dashboardData(officer))?.counts).toEqual(after);
  });
});
