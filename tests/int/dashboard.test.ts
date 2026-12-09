import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { dashboardData, feeDashboard } from "@/lib/db/dashboard";
import { BUDS, gradeId, JUNIOR, RLC, RZG, YEAR } from "./forms";

// PR 6 task 24: the dashboard's fee and grade figures, per role and institution. Fictional pupils written straight in SQL
// (a frozen plan of tuition 6,800: Terms 2,040 · 2,720 · 2,040) with money rows beside them; every figure is read before
// and after, so the stack's other rows do not matter, only this file's.
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `pr6dash-${Date.now()}`;
const TODAY = "2027-11-15"; // Terms 1 and 2 are due, Term 3 is not
const as = (role: Role, institutionIds: string[]): AuthUser => ({
  id: ADMIN_ID,
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
});
const RLC_OFFICER = as("admission_officer", [RLC]);
const RZG_OFFICER = as("admission_officer", [RZG]);
const COORDINATOR = as("academic_coordinator", [RLC]);
const ACCOUNTANT = as("accountant", [RLC]);
const ADMIN = as("super_admin", []);

const fees = async (who: AuthUser, institutionId?: string) =>
  (await feeDashboard(who, { yearId: YEAR, institutionId }, TODAY))!;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const diff = (a: Awaited<ReturnType<typeof fees>>, b: Awaited<ReturnType<typeof fees>>) => ({
  year: {
    total: a.year.total - b.year.total,
    collected: a.year.collected - b.year.collected,
    pending: a.year.pending - b.year.pending,
    notYetDue: a.year.notYetDue - b.year.notYetDue,
  },
  months: a.byMonth.map((m, i) => m.amount - b.byMonth[i]!.amount),
  mode: (m: string) =>
    (a.byMode.find((x) => x.mode === m)?.amount ?? 0) - (b.byMode.find((x) => x.mode === m)?.amount ?? 0),
});

let g7 = "";
let kg1 = "";
const ids: Record<string, string> = {};

async function pupil(label: string, inst: string, program: string, grade: string) {
  const [r] = await db().execute<{ id: string }>(sql`
    with p as (insert into fee_plan (institution_id, academic_year_id, grade_id, admission_type, frozen_at)
        values (${inst}, ${YEAR}, ${grade}, 'new', now()) returning id),
      l as (insert into fee_plan_line (fee_plan_id, kind, label, charge_basis, amount, standard_amount, sort_order)
        select id, 'tuition'::fee_line_kind, 'Tuition fee', 'termly'::line_basis, 6800, 6800, 0 from p),
      s as (insert into student (admission_no, full_name, dob, gender, status)
        values (${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2015-01-01', 'girl', 'active') returning id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status)
    select s.id, ${YEAR}, ${inst}, ${program}, ${grade}, 'new', '2027-04-01', p.id, 'enrolled'::enrolment_status from s, p
    returning id`);
  ids[label] = r!.id;
}

/** A receipt and its term entries, written whole (dated in the past so the table's own check holds). */
type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];
async function paid(
  tx: Tx,
  label: string,
  no: number,
  mode: "cash" | "pos",
  on: string,
  parts: [term: number, amount: number][],
) {
  const amount = sum(parts.map((p) => p[1]));
  const [p] = await tx.execute<{ id: string }>(sql`
    insert into payment (enrolment_id, institution_id, academic_year_id, amount, received_on, mode, reference, receipt_no,
      before_vat_fils, vat_fils, created_by, created_at)
    select e.id, e.institution_id, e.academic_year_id, ${amount}, ${on}::date, ${mode}::payment_mode, 'REF', ${`${TAG}-${no}`},
      ${amount * 100}, 0, ${ADMIN_ID}, (${on}::date + time '10:00') at time zone 'Asia/Dubai'
    from enrolment e where e.id = ${ids[label]!} returning id`);
  for (const [term, a] of parts)
    await tx.execute(sql`insert into term_entry (enrolment_id, term, amount, kind, payment_id, created_by)
      values (${ids[label]!}, ${term}, ${a}, 'payment', ${p!.id}, ${ADMIN_ID})`);
}

let before: Record<string, Awaited<ReturnType<typeof fees>>> = {};
let gradesBefore: Awaited<ReturnType<typeof dashboardData>> = null;

beforeAll(async () => {
  g7 = await gradeId("GRADE-7");
  kg1 = await gradeId("KG-1");
  before = {
    rlc: await fees(RLC_OFFICER),
    rzg: await fees(RZG_OFFICER),
    admin: await fees(ADMIN),
  };
  gradesBefore = await dashboardData(ADMIN);
  await pupil("A", RLC, JUNIOR, g7);
  await pupil("B", RLC, JUNIOR, g7);
  await pupil("C", RZG, BUDS, kg1);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // money rows are insert-only by trigger
    // A: Term 1 paid in cash (2,040), then 100 of it refunded; B: Term 1 (2,040) and 960 of Term 2 by card; C (Raiz Global): 500 cash
    await paid(tx, "A", 1, "cash", "2027-09-01", [[1, 2040]]);
    await paid(tx, "B", 2, "pos", "2027-10-05", [
      [1, 2040],
      [2, 960],
    ]);
    await paid(tx, "C", 3, "cash", "2027-09-02", [[1, 500]]);
    const [r] = await tx.execute<{ id: string }>(sql`
      insert into refund (enrolment_id, institution_id, academic_year_id, term, amount, refunded_on, mode, reference, reason,
        credit_note_no, before_vat_fils, vat_fils, created_by, created_at)
      select e.id, e.institution_id, e.academic_year_id, 1, 100, '2027-10-10', 'cash', null, 'Fictional', ${`${TAG}-CN1`},
        10000, 0, ${ADMIN_ID}, '2027-10-10 10:00+04' from enrolment e where e.id = ${ids.A!} returning id`);
    await tx.execute(sql`insert into term_entry (enrolment_id, term, amount, kind, refund_id, created_by)
      values (${ids.A!}, 1, -100, 'refund', ${r!.id}, ${ADMIN_ID})`);
  });
}, 60_000);

afterAll(async () => {
  const mine = sql`(${sql.join(
    Object.values(ids).map((m) => sql`${m}::uuid`),
    sql`, `,
  )})`;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // money rows are insert-only by trigger
    await tx.execute(sql`delete from term_entry where enrolment_id in ${mine}`);
    await tx.execute(sql`delete from refund where enrolment_id in ${mine}`);
    await tx.execute(sql`delete from payment where enrolment_id in ${mine}`);
    await tx.execute(sql`create temp table gone on commit drop as
      select student_id, fee_plan_id from enrolment where id in ${mine}`);
    await tx.execute(sql`delete from enrolment where id in ${mine}`);
    await tx.execute(sql`delete from student where id in (select student_id from gone)`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from fee_plan where id in (select fee_plan_id from gone)`);
  });
});

describe("the dashboard's fee figures", () => {
  it("an officer of Raiz Learning Centre sees its figures only, and the year's fees add up", async () => {
    const d = diff(await fees(RLC_OFFICER), before.rlc!);
    // A and B: 2 × 6,800; collected 1,940 + 3,000; pending 100 + 2,720 and 1,760; not yet due 2 × 2,040
    expect(d.year).toEqual({ total: 13_600, collected: 4_940, pending: 4_580, notYetDue: 4_080 });
    expect(d.year.collected + d.year.pending + d.year.notYetDue).toBe(d.year.total);
    expect(d.mode("cash")).toBe(2_040);
    expect(d.mode("pos")).toBe(3_000);
    // April is the first month: September is the sixth, October the seventh, net of the refund
    expect(d.months).toEqual([0, 0, 0, 0, 0, 2_040, 2_900, 0, 0, 0, 0, 0]);
  });

  it("whatever the data, the year's fees = collected + pending + not yet due, and Pending now is the same pending", async () => {
    for (const who of [RLC_OFFICER, RZG_OFFICER, ADMIN]) {
      const f = await fees(who);
      expect(f.year.collected + f.year.pending + f.year.notYetDue).toBe(f.year.total);
      expect(f.pendingNow.amount).toBe(f.year.pending);
      expect(f.byMonth).toHaveLength(12);
      expect(f.byMonth[0]).toMatchObject({ label: "Apr" });
    }
  });

  it("an officer of Raiz Global sees only its own pupil", async () => {
    const d = diff(await fees(RZG_OFFICER), before.rzg!);
    expect(d.year).toEqual({ total: 6_800, collected: 500, pending: 4_260, notYetDue: 2_040 });
    expect(d.mode("cash")).toBe(500);
    expect(d.mode("pos")).toBe(0);
  });

  it("the super admin sees both, and the institution filter narrows to one and cannot widen the scope", async () => {
    const all = diff(await fees(ADMIN), before.admin!);
    expect(all.year).toEqual({ total: 20_400, collected: 5_440, pending: 8_840, notYetDue: 6_120 });
    const rzg = diff(await fees(ADMIN, RZG), before.rzg!);
    expect(rzg.year.total).toBe(6_800);
    // an officer of one institution asking for the other gets nothing of it
    const elsewhere = await fees(RLC_OFFICER, RZG);
    expect(elsewhere.year.total).toBe(0);
    expect(elsewhere.topOwing).toEqual([]);
  });

  it("pending by grade and who owes most come from the same pending, in the user's scope", async () => {
    const f = await fees(RLC_OFFICER);
    expect(f.topOwing.length).toBeLessThanOrEqual(10);
    const owes = f.topOwing.map((r) => r.pending);
    expect(owes).toEqual([...owes].sort((a, b) => b - a));
    expect(f.pendingByGrade.every((g) => g.institutionName === "Raiz Learning Centre")).toBe(true);
    expect(sum(f.pendingByGrade.map((g) => g.amount))).toBe(f.year.pending);
    const g7Row = f.pendingByGrade.find((g) => g.gradeId === g7)!;
    const g7Before = before.rlc!.pendingByGrade.find((g) => g.gradeId === g7);
    expect(g7Row.amount - (g7Before?.amount ?? 0)).toBe(4_580);
    expect(g7Row.students - (g7Before?.students ?? 0)).toBe(2);
  });

  it("each role gets the parts of its role", async () => {
    // the coordinator allocates and does not read fees; the accountant reads fees and reviews no admissions
    const coordinator = await dashboardData(COORDINATOR);
    expect(coordinator!.fees).toBeNull();
    expect(coordinator!.admissions).toBe(true);
    const accountant = await dashboardData(ACCOUNTANT);
    expect(accountant!.admissions).toBe(false);
    expect(accountant!.grades).toEqual([]);
    expect(accountant!.fees).not.toBeNull();
    expect(accountant!.fees!.refundRequests).toBeTypeOf("number"); // the accountant refunds
    const officer = await dashboardData(RLC_OFFICER);
    expect(officer!.admissions).toBe(true);
    expect(officer!.fees!.refundRequests).toBeNull(); // an officer asks, and does not decide
    const nobody = await dashboardData(as("admission_officer", []));
    expect(nobody!.admissions).toBe(false);
    expect(nobody!.fees).toBeNull();
  });
});

describe("students by grade", () => {
  it("counts the year's enrolled students per grade and institution, in the user's scope", async () => {
    const count = (d: Awaited<ReturnType<typeof dashboardData>>, grade: string) =>
      d!.grades.find((g) => g.gradeId === grade)?.n ?? 0;
    const admin = await dashboardData(ADMIN);
    expect(count(admin, g7) - count(gradesBefore, g7)).toBe(2);
    expect(count(admin, kg1) - count(gradesBefore, kg1)).toBe(1);
    const rlc = await dashboardData(RLC_OFFICER);
    expect(rlc!.grades.every((g) => g.institutionId === RLC)).toBe(true);
    expect(count(rlc, kg1)).toBe(0);
    const rzg = await dashboardData(RZG_OFFICER);
    expect(rzg!.grades.every((g) => g.institutionId === RZG)).toBe(true);
    // narrowed by the filter
    const only = await dashboardData(ADMIN, { institutionId: RZG });
    expect(only!.grades.every((g) => g.institutionId === RZG)).toBe(true);
  });
});
