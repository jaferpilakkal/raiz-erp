import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { and, asc, eq, gt, inArray, max, notInArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { rollOf } from "@/lib/db/divisions";
import { changeLog, division, document, enrolment, grade, unlockEvent } from "@/lib/db/schema";
import type { CardSnapshot } from "@/lib/documents/cards";
import { approveApplication } from "@/lib/workflows/approve";
import { allocateDivision } from "@/lib/workflows/divisions";
import { code, fixtures, gradeId, OFFICER, RLC, RZG, YEAR } from "./forms";

// Owner decision, 23 Nov 2026 (ADR-022): a division is renamed behind its record's switch (screen 8) and an Enrolled
// student moves to another division of their grade and year behind the student record's switch (screen 12). The real
// server actions, with only the session and Next's cache stubbed: what a crafted request would reach.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { saveDivisionAction } = await import("@/lib/actions/divisions");
const { moveDivisionAction } = await import("@/lib/actions/students");
const { unlockAction } = await import("@/lib/actions/unlock");

const TAG = `moves-${Date.now()}`;
const PREV_YEAR = "33333333-3333-4333-8333-333333333332";
const COORD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // Raiz Learning Centre coordinator
const as = (id: string, role: Role, ...institutionIds: string[]) => {
  session.user = {
    id,
    ...rolesFor(role, institutionIds),
    isActive: true,
    institutionIds,
    fullName: "Test",
    email: null,
    staffId: null,
  } satisfies SessionUser;
};
const coordinator = () => as(COORD, "academic_coordinator", RLC);
const fd = (o: Record<string, string | number>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, String(v));
  return f;
};

const f = fixtures(TAG);
const divisions: string[] = [];
let earlierUnlocks: string[] = []; // unlock events already there: the only ones left after this file
beforeAll(async () => {
  earlierUnlocks = (await db().select({ id: unlockEvent.id }).from(unlockEvent)).map((e) => e.id);
});
afterAll(async () => {
  // unlock events are append-only (a trigger refuses deletes); this file's own fictional ones go, with triggers off
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.delete(unlockEvent).where(notInArray(unlockEvent.id, earlierUnlocks));
  });
  await f.cleanup(); // enrolments and their documents first: they reference the divisions
  if (divisions.length) await db().delete(division).where(inArray(division.id, divisions));
});

/** A division made directly (the workflows have their own tests), tracked for clean-up. */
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

const enrolmentRow = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0];

/** A GRADE-7 Raiz Learning Centre form, approved: Approved, letter v1, no division. */
async function approved(name: string) {
  const id = await f.submit({ studentName: `${TAG} ${name}` });
  await f.confirm(id);
  const r = await approveApplication(OFFICER, id);
  if (!r.ok) throw new Error(r.error.message);
  return (await db().select().from(enrolment).where(eq(enrolment.applicationId, id)))[0];
}

/** Approved, then allocated to `divisionId`: Enrolled, with ID and OT card v1. */
async function enrolled(name: string, divisionId: string) {
  const e = await approved(name);
  const r = await allocateDivision(COORD, { divisionId, enrolment: [e.id] });
  if (!r.ok) throw new Error(r.error.message);
  return enrolmentRow(e.id);
}

type Kind = "admission_letter" | "id_card" | "ot_card";
const versions = (enrolmentId: string, kind: Kind) =>
  db()
    .select()
    .from(document)
    .where(and(eq(document.enrolmentId, enrolmentId), eq(document.kind, kind)))
    .orderBy(asc(document.version));
const printed = (d: { snapshot: unknown }, label: string) =>
  (d.snapshot as CardSnapshot).rows.find((r) => r.label === label)?.value;
const documentCount = async (ids: string[]) =>
  (await db().select({ id: document.id }).from(document).where(inArray(document.enrolmentId, ids))).length;
const lastLogId = async () =>
  (
    await db()
      .select({ m: max(changeLog.id) })
      .from(changeLog)
  )[0].m ?? 0;
const logsAfter = (id: number, ...tables: string[]) =>
  db()
    .select()
    .from(changeLog)
    .where(and(gt(changeLog.id, id), inArray(changeLog.tableName, tables)));

describe("renaming a division (screen 8)", () => {
  it("gives each student's cards a new version that prints the new name; the letter keeps its version", async () => {
    const d = await newDivision();
    const e = await enrolled("Ann", d.id);
    expect(printed((await versions(e.id, "id_card"))[0], "Grade · division")).toBe(`GRADE-7 · ${d.name}`);

    coordinator();
    const name = `${TAG}-Z`;
    expect(await saveDivisionAction(d.id, fd({ name: ` ${name} `, capacity: 25, classTeacherId: "" }))).toEqual({
      ok: true,
    });
    expect((await db().select().from(division).where(eq(division.id, d.id)))[0].name).toBe(name);
    const ids = await versions(e.id, "id_card");
    const ots = await versions(e.id, "ot_card");
    expect(ids.map((v) => [v.version, v.reason])).toEqual([
      [1, "allocation"],
      [2, "change"],
    ]);
    expect(printed(ids[0], "Grade · division")).toBe(`GRADE-7 · ${d.name}`); // the old version is kept as printed
    expect(printed(ids[1], "Grade · division")).toBe(`GRADE-7 · ${name}`);
    expect(ots.map((v) => v.version)).toEqual([1, 2]);
    expect(printed(ots[1], "Class")).toBe(`GRADE-7 · ${name}`);
    expect((await versions(e.id, "admission_letter")).map((v) => v.version)).toEqual([1]); // it prints no division

    // a save that keeps the name (capacity only) writes no card
    expect(code(await saveDivisionAction(d.id, fd({ name, capacity: 30, classTeacherId: "" })))).toBe("ok");
    expect(await versions(e.id, "id_card")).toHaveLength(2);
  });

  it("refuses a name in use in the grade and year at the name field, and an officer; nothing is written", async () => {
    const a = await newDivision();
    const b = await newDivision();
    const e = await enrolled("Bea", b.id);
    const before = await lastLogId();
    const docs = await documentCount([e.id]);

    coordinator();
    const r = await saveDivisionAction(b.id, fd({ name: a.name.toUpperCase(), capacity: 10, classTeacherId: "" }));
    const message = `There is already a division ${a.name.toUpperCase()} in this grade.`;
    expect(r).toEqual({ ok: false, error: { code: "duplicate", message, fields: { name: message } } });
    as(OFFICER, "admission_officer", RLC);
    expect(code(await saveDivisionAction(b.id, fd({ name: `${TAG}-Q`, capacity: 10, classTeacherId: "" })))).toBe(
      "not_found",
    );
    expect((await db().select().from(division).where(eq(division.id, b.id)))[0]).toMatchObject({
      name: b.name,
      capacity: 25,
    });
    expect(await documentCount([e.id])).toBe(docs);
    expect(await logsAfter(before, "division", "document")).toEqual([]);

    // its own name in other letters is no clash
    coordinator();
    expect(code(await saveDivisionAction(b.id, fd({ name: b.name.toUpperCase(), capacity: 25 })))).toBe("ok");
  });
});

describe("moving an Enrolled student to another division of the grade and year (screen 12)", () => {
  it("moves the student and its cards, audited; both rolls follow and a full division warns", async () => {
    const from = await newDivision();
    const to = await newDivision({ capacity: 1 });
    const ann = await enrolled("Ann", to.id);
    const ben = await enrolled("Ben", from.id);
    const cyd = await enrolled("Cyd", from.id);
    const before = await lastLogId();

    coordinator();
    expect(await moveDivisionAction(ben.id, fd({ divisionId: to.id, version: ben.version }))).toEqual({
      ok: true,
      message: `${to.name} now has 2 students for 1 place.`,
    });
    expect(await enrolmentRow(ben.id)).toMatchObject({
      divisionId: to.id,
      status: "enrolled",
      version: ben.version + 1,
    });
    const ids = await versions(ben.id, "id_card");
    expect(ids.map((v) => [v.version, v.reason])).toEqual([
      [1, "allocation"],
      [2, "change"],
    ]);
    expect(printed(ids[1], "Grade · division")).toBe(`GRADE-7 · ${to.name}`);
    expect(printed((await versions(ben.id, "ot_card"))[1], "Class")).toBe(`GRADE-7 · ${to.name}`);
    expect(await versions(ben.id, "admission_letter")).toHaveLength(1);
    const logs = await logsAfter(before, "enrolment");
    expect(logs.map((l) => [l.action, l.actorUserId, l.reason])).toEqual([["update", COORD, "unlock"]]);

    // the roll is alphabetical and numbered on read: Cyd moves up in the old one, Ben joins Ann in the new one
    expect((await rollOf(from.id)).map((r) => [r.roll, r.enrolmentId])).toEqual([[1, cyd.id]]);
    expect((await rollOf(to.id)).map((r) => [r.roll, r.enrolmentId])).toEqual([
      [1, ann.id],
      [2, ben.id],
    ]);

    // the division it is already in: nothing to move, nothing written
    expect(code(await moveDivisionAction(ben.id, fd({ divisionId: to.id, version: ben.version + 1 })))).toBe("ok");
    expect((await enrolmentRow(ben.id)).version).toBe(ben.version + 1);
  });

  it("refuses another grade, year or centre, a student not Enrolled, a stale page, another centre and an officer", async () => {
    const from = await newDivision();
    const to = await newDivision();
    const otherGrade = await newDivision({ grade: "GRADE-8" });
    const otherYear = await newDivision({ yearId: PREV_YEAR });
    const otherCentre = await newDivision({ institutionId: RZG, grade: "KG-1" });
    const e = await enrolled("Dev", from.id);
    const waiting = await approved("Eva"); // Approved, no division
    const before = await lastLogId();
    const docs = await documentCount([e.id, waiting.id]);
    const move = (id: string, divisionId: string, version: number | string = e.version) =>
      moveDivisionAction(id, fd({ divisionId, version }));

    const refused: [string, string, () => void, () => ReturnType<typeof moveDivisionAction>][] = [
      ["another grade", "wrong_grade", coordinator, () => move(e.id, otherGrade.id)],
      ["another year", "wrong_grade", coordinator, () => move(e.id, otherYear.id)],
      ["another centre's division", "wrong_grade", coordinator, () => move(e.id, otherCentre.id)],
      ["an unknown division", "wrong_grade", coordinator, () => move(e.id, crypto.randomUUID())],
      ["not Enrolled", "not_enrolled", coordinator, () => move(waiting.id, to.id, waiting.version)],
      ["a stale page", "stale", coordinator, () => move(e.id, to.id, e.version - 1)],
      ["a crafted version", "invalid", coordinator, () => move(e.id, to.id, "x")],
      ["another centre", "not_found", () => as(COORD, "academic_coordinator", RZG), () => move(e.id, to.id)],
      ["an officer", "not_found", () => as(OFFICER, "admission_officer", RLC), () => move(e.id, to.id)],
    ];
    for (const [name, expected, signIn, attempt] of refused) {
      signIn();
      expect(code(await attempt()), name).toBe(expected);
    }
    expect(await enrolmentRow(e.id)).toMatchObject({ divisionId: from.id, version: e.version });
    expect(await enrolmentRow(waiting.id)).toMatchObject({ divisionId: null, status: "approved" });
    expect(await documentCount([e.id, waiting.id])).toBe(docs);
    expect(await logsAfter(before, "enrolment", "document")).toEqual([]);
  });

  it("the Division switch records who unlocked, for those who may move a student only", async () => {
    const d = await newDivision();
    const e = await enrolled("Fay", d.id);
    const events = () => db().select().from(unlockEvent).where(eq(unlockEvent.recordId, e.id));

    as(OFFICER, "admission_officer", RLC);
    expect(code(await unlockAction("enrolment", "division", e.id))).toBe("not_found");
    as(COORD, "academic_coordinator", RZG);
    expect(code(await unlockAction("enrolment", "division", e.id))).toBe("not_found");
    expect(await events()).toEqual([]);

    coordinator();
    expect(await unlockAction("enrolment", "division", e.id)).toEqual({ ok: true });
    expect(await events()).toMatchObject([
      { actorUserId: COORD, record: "enrolment", recordId: e.id, section: "division" },
    ]);
  });
});
