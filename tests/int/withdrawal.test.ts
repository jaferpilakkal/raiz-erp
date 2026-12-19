import "./setup";
import { rolesFor } from "./users";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { aisha, frozenPlan, ten } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { studentFees } from "@/lib/db/collection";
import { refundRequests } from "@/lib/db/refund-requests";
import { division, enrolment, feeChangeNote, feePlan, feePlanLine, institution, student } from "@/lib/db/schema";
import { studentRecord } from "@/lib/db/students";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { collectInput, refundRequestInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { requestRefund } from "@/lib/workflows/collection/money";
import { changeStatus } from "@/lib/workflows/students";
import { areaId, gradeId, JUNIOR, RLC, YEAR } from "./forms";
import { assertMoneyHeld, clearNumbers } from "./money";

// The refresh runs last in a withdrawal's transaction, so a test can fail it to prove the unticks roll back with it.
vi.mock("@/lib/documents/refresh", async (orig) => {
  const m = await orig<typeof import("@/lib/documents/refresh")>();
  return { ...m, refreshDocuments: vi.fn(m.refreshDocuments) };
});
const { refreshDocuments } = await import("@/lib/documents/refresh");

// M13 task 7, decision 10: a withdrawal unticks the months after the effective month in its own transaction.
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m13wd-${Date.now()}`;
const TODAY = "2027-11-15";
const NOW = new Date("2027-11-15T10:00:00+04:00");
const COLLECTOR: AuthUser = {
  id: ADMIN_ID,
  ...rolesFor("admission_officer", [RLC]),
  isActive: true,
  institutionIds: [RLC],
};
const DEC_TO_MAR = ten(0b1111000000);

let div = "";
const made: string[] = [];
let trn: string | null = null;

/** Aisha (GRADE-7, Baniyas transport) with a frozen plan, enrolled in the division. */
async function pupil(label: string) {
  const grade = await gradeId("GRADE-7");
  const plan = computeFeePlan(aisha);
  const [fp] = await db()
    .insert(feePlan)
    .values({ institutionId: RLC, academicYearId: YEAR, gradeId: grade, admissionType: "new", ...frozenPlan() })
    .returning();
  const home = await areaId("Baniyas");
  await db()
    .insert(feePlanLine)
    .values(
      plan.lines.map((l, i) => ({
        feePlanId: fp!.id,
        kind: l.kind === "tuition" || l.kind === "transport" ? l.kind : ("adhoc" as const),
        areaId: l.kind === "transport" ? home : null,
        label: l.label,
        chargeBasis: l.basis,
        amount: l.amount,
        standardAmount: l.kind === "tuition" || l.kind === "transport" ? l.amount : null,
        sortOrder: i,
        monthMask: l.months,
        term: l.term ?? null,
      })),
    );
  const [r] = await db().execute<{ id: string }>(sql`
    with s as (insert into student (admission_no, full_name, dob, gender, status)
      values (${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2015-01-01', 'girl', 'active') returning id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status, division_id)
    select s.id, ${YEAR}, ${RLC}, ${JUNIOR}, ${grade}, 'new'::admission_type, '2027-04-01', ${fp!.id},
      'enrolled'::enrolment_status, ${div}::uuid from s returning id`);
  made.push(r!.id);
  return r!.id;
}

const enrol = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0]!;
const rowsOf = async (id: string) =>
  db()
    .select()
    .from(feePlanLine)
    .where(eq(feePlanLine.feePlanId, (await enrol(id)).feePlanId));
const masks = async (id: string) => (await rowsOf(id)).map((l) => [l.id, l.monthMask]);
const planVersion = async (id: string) =>
  (
    await db()
      .select()
      .from(feePlan)
      .where(eq(feePlan.id, (await enrol(id)).feePlanId))
  )[0]!.version;
const notes = (id: string) => db().select().from(feeChangeNote).where(eq(feeChangeNote.enrolmentId, id));
const pay = (enrolmentId: string, amount: number, receivedOn: string) =>
  collectPayment(
    COLLECTOR,
    collectInput.parse({ enrolmentId, amount, mode: "pos", reference: "POS-1", receivedOn }),
    TODAY,
    NOW,
  );
const withdraw = async (id: string, effectiveDate: string, reason = "Family moved abroad") =>
  changeStatus(ADMIN_ID, {
    id,
    version: (await enrol(id)).version,
    status: "withdrawn",
    effectiveDate,
    reason,
  });

beforeAll(async () => {
  trn = (await db().select({ t: institution.trn }).from(institution).where(eq(institution.id, RLC)))[0]!.t;
  await withActor(ADMIN_ID, "test", (tx) =>
    tx.update(institution).set({ trn: "100000000000003" }).where(eq(institution.id, RLC)),
  );
  [{ id: div }] = await db()
    .insert(division)
    .values({
      institutionId: RLC,
      academicYearId: YEAR,
      programId: JUNIOR,
      gradeId: await gradeId("GRADE-7"),
      name: TAG,
      capacity: 25,
    })
    .returning();
}, 60_000);

afterAll(async () => {
  await withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn }).where(eq(institution.id, RLC)));
  if (!made.length) return;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // money rows and notes are insert-only
    const ids = sql.join(
      made.map((m) => sql`${m}::uuid`),
      sql`, `,
    );
    const planIds = (
      await tx.execute<{ id: string }>(sql`select fee_plan_id as id from enrolment where id in (${ids})`)
    ).map((r) => r.id);
    const studentIds = (
      await tx.execute<{ id: string }>(sql`select student_id as id from enrolment where id in (${ids})`)
    ).map((r) => r.id);
    const list = (xs: string[]) =>
      sql`(${sql.join(
        xs.map((x) => sql`${x}::uuid`),
        sql`, `,
      )})`;
    await tx.execute(sql`delete from refund_request where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from term_entry where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from document where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from payment where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_change_note where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in ${list(planIds)}`);
    await tx.execute(sql`delete from discount where fee_plan_id in ${list(planIds)}`);
    await tx.delete(enrolment).where(inArray(enrolment.id, made));
    await tx.execute(sql`delete from fee_plan where id in ${list(planIds)}`);
    await tx.delete(student).where(inArray(student.id, studentIds));
  });
  await clearNumbers(RLC);
  await db().delete(division).where(eq(division.id, div));
});

describe("a withdrawal unticks the months after its month (decision 10)", () => {
  it("effective 15 Nov 2027: Dec-Mar off on every monthly and tuition row, one-time rows stay, the note is written", async () => {
    const id = await pupil("W1");
    const before = await rowsOf(id);
    const v = await planVersion(id);
    expect(await withdraw(id, "2027-11-15")).toEqual({ ok: true });
    const after = await rowsOf(id);
    for (const l of after) {
      const was = before.find((b) => b.id === l.id)!;
      expect(l.monthMask, l.label).toBe(l.chargeBasis === "one_time" ? was.monthMask : was.monthMask & ~DEC_TO_MAR);
      expect(l.term).toBe(was.term);
    }
    expect(after.some((l) => l.chargeBasis === "one_time")).toBe(true);
    expect(after.filter((l) => l.chargeBasis !== "one_time").every((l) => (l.monthMask & DEC_TO_MAR) === 0)).toBe(true);
    expect(await planVersion(id)).toBe(v + 1);
    expect(await notes(id)).toMatchObject([
      {
        feePlanVersion: v + 1,
        summary: "Withdrawn from 15 Nov 2027: months after November unticked",
        note: "Family moved abroad",
        createdBy: ADMIN_ID,
      },
    ]);
    expect((await enrol(id)).status).toBe("withdrawn");
  });

  it("before the year's first month all ten are unticked; after March none", async () => {
    const early = await pupil("W2");
    const ev = await planVersion(early);
    expect(await withdraw(early, "2027-02-01")).toEqual({ ok: true });
    expect(await planVersion(early)).toBe(ev + 1);
    expect((await notes(early))[0]!.summary).toBe("Withdrawn from 1 Feb 2027: all months unticked");
    expect((await rowsOf(early)).filter((l) => l.chargeBasis !== "one_time").every((l) => l.monthMask === 0)).toBe(
      true,
    );

    const late = await pupil("W3");
    const was = { masks: await masks(late), v: await planVersion(late) };
    expect(await withdraw(late, "2028-05-01")).toEqual({ ok: true });
    expect(await masks(late)).toEqual(was.masks);
    expect(await planVersion(late)).toBe(was.v); // nothing changed: no version, no note
    expect(await notes(late)).toEqual([]);
    expect((await enrol(late)).status).toBe("withdrawn");
  });

  it("a failure forced after the unticks leaves every mask, the status, the version and the notes as they were", async () => {
    const id = await pupil("W4");
    const was = { masks: await masks(id), e: await enrol(id), v: await planVersion(id) };
    // the refresh is the last step of the transaction; failing it fails everything the withdrawal wrote before it
    vi.mocked(refreshDocuments).mockImplementationOnce(async () => {
      throw new Error("forced after the unticks");
    });
    await expect(withdraw(id, "2027-11-15")).rejects.toThrow("forced after the unticks");
    expect(await masks(id)).toEqual(was.masks);
    expect(await enrol(id)).toEqual(was.e);
    expect((await db().select().from(student).where(eq(student.id, was.e.studentId)))[0]!.status).toBe("active");
    expect(await planVersion(id)).toBe(was.v);
    expect(await notes(id)).toEqual([]);
  });

  it("a term paid ahead shows Overpaid once its months are unticked", async () => {
    const id = await pupil("W5");
    expect(await pay(id, 3317 + 3622, "2027-04-10")).toMatchObject({ ok: true });
    expect(await withdraw(id, "2027-11-15")).toEqual({ ok: true });
    const f = (await studentFees(COLLECTOR, id, "2028-01-10"))!;
    expect(f.terms[1]!.state).toBe("Overpaid"); // December's share is no longer owed
    expect(f.terms[1]!.paid).toBeGreaterThan(f.terms[1]!.total);
    await assertMoneyHeld(id);
  });

  it("a term paid ahead that the withdrawal empties shows Overpaid, before it is due too (Codex on #68)", async () => {
    const id = await pupil("W7");
    expect(await pay(id, 9655, "2027-04-10")).toMatchObject({ ok: true }); // the whole year
    expect(await withdraw(id, "2027-12-15")).toEqual({ ok: true }); // January to March unticked
    const f = (await studentFees(COLLECTOR, id, "2027-12-20"))!;
    expect([f.terms[2]!.total, f.terms[2]!.paid > 0, f.terms[2]!.state]).toEqual([0, true, "Overpaid"]);
    await assertMoneyHeld(id);
  });

  it("the record says what is still owed or due back, and a refund request waiting for the child says it too (gap 8)", async () => {
    const balance = async (id: string) => (await studentRecord(id))!.balance;
    const owes = await pupil("W8");
    expect(await balance(owes)).toBeNull(); // not withdrawn: nothing to settle
    expect(await pay(owes, 1000, "2027-04-10")).toMatchObject({ ok: true });
    expect(await withdraw(owes, "2027-11-15")).toEqual({ ok: true });
    const charged = (await studentFees(COLLECTOR, owes, TODAY))!.terms.reduce((n, t) => n + t.total, 0);
    expect(await balance(owes)).toBe(charged - 1000);

    const paidAll = await pupil("W9");
    expect(await pay(paidAll, 9655, "2027-04-10")).toMatchObject({ ok: true }); // the whole year
    expect(await withdraw(paidAll, "2027-11-15")).toEqual({ ok: true });
    expect(await balance(paidAll)).toBe(charged - 9655);
    const ask = { enrolmentId: paidAll, term: 3, amount: 100, reason: "Family moved abroad" };
    expect(await requestRefund(COLLECTOR, refundRequestInput.parse(ask))).toMatchObject({ ok: true });
    const approver: AuthUser = { ...COLLECTOR, ...rolesFor("accountant", [RLC]) };
    expect((await refundRequests(approver))!.find((r) => r.enrolmentId === paidAll)).toMatchObject({
      status: "pending", // not declined by itself
      left: { on: "2027-11-15", dueBack: 9655 - charged },
    });
  });

  it("Completed changes no row, no version and no note", async () => {
    const id = await pupil("W6");
    const was = { masks: await masks(id), v: await planVersion(id) };
    const r = await changeStatus(ADMIN_ID, {
      id,
      version: (await enrol(id)).version,
      status: "completed",
      effectiveDate: "2027-11-15",
      reason: null,
    });
    expect(r).toEqual({ ok: true });
    expect(await masks(id)).toEqual(was.masks);
    expect(await planVersion(id)).toBe(was.v);
    expect(await notes(id)).toEqual([]);
  });
});
