import "./setup";
import { and, asc, eq, gt, inArray, max } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, type Tx } from "@/lib/db/client";
import { changeLog, division, document, enrolment, student } from "@/lib/db/schema";
import { approveApplication } from "@/lib/workflows/approve";
import { allocateDivision } from "@/lib/workflows/divisions";
import { setSiblingVerdict } from "@/lib/workflows/review";
import { changeStatus } from "@/lib/workflows/students";
import { broken, code, fixtures, gradeId, JUNIOR, OFFICER, OMAR, RLC, YEAR } from "./forms";

const TAG = `m9stu-${Date.now()}`;
const COORD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // Raiz Learning Centre coordinator
const f = fixtures(TAG);
const divisions: string[] = [];
afterAll(async () => {
  await f.cleanup(); // enrolments and their documents first: they reference the divisions
  if (divisions.length) await db().delete(division).where(inArray(division.id, divisions));
});

const enrolmentRow = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0];
const studentRow = async (id: string) => (await db().select().from(student).where(eq(student.id, id)))[0];
const documents = (enrolmentId: string) =>
  db().select().from(document).where(eq(document.enrolmentId, enrolmentId)).orderBy(asc(document.id));
const lastLogId = async () =>
  (
    await db()
      .select({ m: max(changeLog.id) })
      .from(changeLog)
  )[0].m ?? 0;

/** A form submitted, confirmed and approved: its enrolment is Approved, with letter v1. */
async function approvedEnrolment(over: Record<string, unknown> = {}) {
  const id = await f.submit(over);
  const no = await f.confirm(id);
  const r = await approveApplication(OFFICER, id);
  if (!r.ok) throw new Error(r.error.message);
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  return { ...e, no };
}

/** Approved, then allocated to a fresh GRADE-7 division: Enrolled, with both cards. */
async function enrolledEnrolment() {
  const e = await approvedEnrolment();
  const [d] = await db()
    .insert(division)
    .values({
      institutionId: RLC,
      academicYearId: YEAR,
      programId: JUNIOR,
      gradeId: await gradeId("GRADE-7"),
      name: `${TAG}-${divisions.length}`,
      capacity: 25,
    })
    .returning();
  divisions.push(d.id);
  const r = await allocateDivision(COORD, { divisionId: d.id, enrolment: [e.id] });
  if (!r.ok) throw new Error(r.error.message);
  return { ...(await enrolmentRow(e.id)), no: e.no };
}

const DAY = "2027-02-01";
const withdraw = (e: { id: string; version: number }, reason = "Family moved abroad") =>
  changeStatus(OFFICER, { id: e.id, version: e.version, status: "withdrawn", effectiveDate: DAY, reason });

/** The constraint `write` breaks, or "" when it succeeds; never committed either way. */
const brokenInRollback = (write: (tx: Tx) => Promise<unknown>) =>
  broken(
    db().transaction(async (tx) => {
      await write(tx);
      throw new Error("rolled back");
    }),
  );

describe("enrolment status columns (M9)", () => {
  it("needs a reason for Withdrawn and an effective date for Withdrawn and Completed", async () => {
    const [{ id: omar }] = await db().select({ id: student.id }).from(student).where(eq(student.admissionNo, OMAR));
    const set = (s: Partial<typeof enrolment.$inferInsert>) => (tx: Tx) =>
      tx.update(enrolment).set(s).where(eq(enrolment.studentId, omar));
    const day = "2026-11-18";
    expect(await brokenInRollback(set({ status: "withdrawn", statusEffectiveDate: day }))).toBe(
      "enrolment_withdrawn_reason",
    );
    expect(await brokenInRollback(set({ status: "withdrawn", statusReason: "Moved abroad" }))).toBe(
      "enrolment_status_dated",
    );
    expect(await brokenInRollback(set({ status: "completed" }))).toBe("enrolment_status_dated");
    expect(await brokenInRollback(set({ status: "completed", statusEffectiveDate: day }))).toBe("");
    expect(
      await brokenInRollback(set({ status: "withdrawn", statusReason: "Moved abroad", statusEffectiveDate: day })),
    ).toBe("");
  });
});

describe("changeStatus (screen 12, data-model §4)", () => {
  it("Approved → Withdrawn: reason and date kept, the student follows, the letter gets no new version", async () => {
    const e = await approvedEnrolment();
    const before = await documents(e.id);
    expect(before.map((d) => d.kind)).toEqual(["admission_letter"]);
    const log = await lastLogId();
    expect(await withdraw(e)).toEqual({ ok: true });
    expect(await enrolmentRow(e.id)).toMatchObject({
      status: "withdrawn",
      statusReason: "Family moved abroad",
      statusEffectiveDate: DAY,
      version: e.version + 1,
    });
    expect((await studentRow(e.studentId)).status).toBe("withdrawn");
    expect(await documents(e.id)).toEqual(before);
    const [entry] = await db()
      .select()
      .from(changeLog)
      .where(and(gt(changeLog.id, log), eq(changeLog.tableName, "enrolment")));
    expect(entry).toMatchObject({ actorUserId: OFFICER, reason: "change_status", rowId: e.id });
  });

  it("Enrolled → Completed keeps the student Active (Alumni comes with promotion); Enrolled → Withdrawn", async () => {
    const a = await enrolledEnrolment();
    expect(
      await changeStatus(OFFICER, {
        id: a.id,
        version: a.version,
        status: "completed",
        effectiveDate: DAY,
        reason: null,
      }),
    ).toEqual({ ok: true });
    expect(await enrolmentRow(a.id)).toMatchObject({
      status: "completed",
      statusEffectiveDate: DAY,
      statusReason: null,
    });
    expect((await studentRow(a.studentId)).status).toBe("active");

    const b = await enrolledEnrolment();
    const cards = await documents(b.id);
    expect(await withdraw(b)).toEqual({ ok: true });
    expect((await enrolmentRow(b.id)).status).toBe("withdrawn");
    expect((await studentRow(b.studentId)).status).toBe("withdrawn");
    expect(await documents(b.id)).toEqual(cards);
  });

  it("refuses a move the state machine does not allow, a stale version and an unknown id, writing nothing", async () => {
    const e = await approvedEnrolment();
    const done = { id: e.id, version: e.version, effectiveDate: DAY, reason: null };
    expect(await changeStatus(OFFICER, { ...done, status: "completed" })).toMatchObject({
      ok: false,
      error: { code: "not_allowed", message: "An Approved student cannot move to Completed." },
    });
    expect(code(await withdraw({ id: e.id, version: e.version + 1 }))).toBe("stale");
    expect(code(await withdraw({ id: "00000000-0000-4000-8000-000000000000", version: 1 }))).toBe("not_found");
    expect(await enrolmentRow(e.id)).toMatchObject({ status: "approved", version: e.version, statusReason: null });
    expect((await studentRow(e.studentId)).status).toBe("active");

    expect(await withdraw(e)).toEqual({ ok: true });
    const w = await enrolmentRow(e.id);
    expect(code(await withdraw(w, "Twice"))).toBe("not_allowed"); // Withdrawn is final
    expect((await enrolmentRow(e.id)).statusReason).toBe("Family moved abroad");
  });

  it("a withdrawn student is no longer an elder sibling for the 10%", async () => {
    const elder = await approvedEnrolment({ dob: "2012-01-01" });
    const child = await f.submit({ siblingClaimed: "yes" });
    await f.confirm(child);
    expect(await withdraw(elder)).toEqual({ ok: true });
    expect(code(await setSiblingVerdict(OFFICER, child, { verdict: "verified", siblingAdmissionNo: elder.no }))).toBe(
      "sibling_inactive",
    );
  });
});
