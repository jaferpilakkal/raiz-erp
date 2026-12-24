import "./setup";
import { authUserFor, rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { actingClassTeacher, division, staffAccess, staffLeave, staffMember, userProfile } from "@/lib/db/schema";
import { academicsToday, officeNeeds } from "@/lib/db/teachers/needs";
import { withActor } from "@/lib/db/with-actor";
import { teacherNeeds } from "@/lib/teachers/needs";
import { leavingInput } from "@/lib/validators/hr";
import { readBellTo } from "@/lib/workflows/bell";
import { removeStaff } from "@/lib/workflows/hr/leaving";
import { dashboardData, feeDashboard } from "@/lib/db/dashboard";
import { collectionList } from "@/lib/db/collection";
import { today } from "@/lib/db/applications";
import { allocationQueue } from "@/lib/db/divisions";
import { pendingRefundRequests } from "@/lib/db/refund-requests";
import { studentsList } from "@/lib/db/students";
import { openingYears, pickYears } from "@/lib/db/years";
import { cleanBooks, pupil as child, SUPER, testBooks, yearAt } from "./books";
import { BUDS, code, gradeId, JUNIOR, OFFICER, RLC, RZG, yearOf, YEARS } from "./forms";
import { owedBefore } from "./money";
import { cleanStaff, dropLogins, personOf, testStaff } from "./staff";

// PR 6 task 24: the dashboard's fee and grade figures, per role and institution. Fictional pupils written straight in SQL
// (a frozen plan of tuition 6,800: Terms 2,040 · 2,720 · 2,040) with money rows beside them; every figure is read before
// and after, so the stack's other rows do not matter, only this file's.
// only the last block calls an action: who is signed in is set there
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { nameActingTeacherAction } = await import("@/lib/actions/teachers");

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
  (await feeDashboard(who, { yearIds: YEARS, institutionId }, TODAY))!;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const diff = (a: Awaited<ReturnType<typeof fees>>, b: Awaited<ReturnType<typeof fees>>) => ({
  year: {
    total: a.year.total - b.year.total,
    collected: a.year.collected - b.year.collected,
    pending: a.year.pending - b.year.pending,
    notYetDue: a.year.notYetDue - b.year.notYetDue,
    overpaid: a.year.overpaid - b.year.overpaid,
  },
  // by label: a "Before Apr" column exists only while there is money before the year
  month: (label: string) =>
    (a.byMonth.find((m) => m.label === label)?.amount ?? 0) - (b.byMonth.find((m) => m.label === label)?.amount ?? 0),
  mode: (m: string) =>
    (a.byMode.find((x) => x.mode === m)?.amount ?? 0) - (b.byMode.find((x) => x.mode === m)?.amount ?? 0),
});

let g7 = "";
let kg1 = "";
const ids: Record<string, string> = {};

async function pupil(label: string, inst: string, program: string, grade: string) {
  const [r] = await db().execute<{ id: string }>(sql`
    with p as (insert into fee_plan (institution_id, academic_year_id, grade_id, admission_type, frozen_at, months_from,
        term_months)
        values (${inst}, ${yearOf(inst)}, ${grade}, 'new', now(), '2027-04-01', '{7,480,3584}') returning id),
      l as (insert into fee_plan_line (fee_plan_id, kind, label, charge_basis, amount, standard_amount, sort_order)
        select id, 'tuition'::fee_line_kind, 'Tuition fee', 'termly'::line_basis, 6800, 6800, 0 from p),
      f as (insert into family default values returning id),
    s as (insert into student (family_id, admission_no, full_name, dob, gender, status)
        values ((select id from f), ${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2015-01-01', 'girl', 'active') returning id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status)
    select s.id, ${yearOf(inst)}, ${inst}, ${program}, ${grade}, 'new', '2027-04-01', p.id, 'enrolled'::enrolment_status from s, p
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
  cancelled = false,
) {
  const amount = sum(parts.map((p) => p[1]));
  const [p] = await tx.execute<{ id: string }>(sql`
    insert into payment (enrolment_id, institution_id, academic_year_id, amount, received_on, mode, reference, receipt_no,
      before_vat_fils, vat_fils, created_by, created_at, cancelled_at, cancelled_by, cancel_reason, credit_note_no)
    select e.id, e.institution_id, e.academic_year_id, ${amount}, ${on}::date, ${mode}::payment_mode, 'REF', ${`${TAG}-${no}`},
      ${amount * 100}, 0, ${ADMIN_ID}, (${on}::date + time '10:00') at time zone 'Asia/Dubai',
      ${cancelled ? sql`now()` : null}, ${cancelled ? ADMIN_ID : null}, ${cancelled ? "Fictional" : null},
      ${cancelled ? `${TAG}-CN${no}` : null}
    from enrolment e where e.id = ${ids[label]!} returning id`);
  for (const [term, a] of parts)
    await tx.execute(sql`insert into term_entry (enrolment_id, term, amount, kind, payment_id, created_by)
      values (${ids[label]!}, ${term}, ${a}, 'payment', ${p!.id}, ${ADMIN_ID})`);
  // a cancelled receipt: its entries are undone by cancellation entries, and it counts nowhere
  if (cancelled)
    for (const [term, a] of parts)
      await tx.execute(sql`insert into term_entry (enrolment_id, term, amount, kind, payment_id, created_by)
        values (${ids[label]!}, ${term}, ${-a}, 'cancellation', ${p!.id}, ${ADMIN_ID})`);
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
  await pupil("D", RLC, JUNIOR, g7);
  await pupil("E", RZG, BUDS, kg1);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // money rows are insert-only by trigger
    // A: Term 1 paid in cash (2,040), then 100 of it refunded; B: Term 1 (2,040) and 960 of Term 2 by card; C (Raiz Global): 500 cash
    await paid(tx, "A", 1, "cash", "2027-09-01", [[1, 2040]]);
    await paid(tx, "B", 2, "pos", "2027-10-05", [
      [1, 2040],
      [2, 960],
    ]);
    await paid(tx, "C", 3, "cash", "2027-09-02", [[1, 500]]);
    // A's receipt of 700 in cash was cancelled: it counts in no figure
    await paid(tx, "A", 4, "cash", "2027-09-03", [[1, 700]], true);
    // D paid Term 3 by card above its total of 2,040: 60 is overpaid, and is not collected against a fee
    await paid(tx, "D", 5, "pos", "2027-10-20", [[3, 2100]]);
    // E (Raiz Global) paid 300 in cash before the year starts: it lands in the "Before Apr" column
    await paid(tx, "E", 6, "cash", "2027-03-15", [[1, 300]]);
    await tx.execute(sql`insert into refund_request (enrolment_id, institution_id, academic_year_id, term, amount, reason, requested_by)
      select id, institution_id, academic_year_id, 3, 60, 'Fictional', ${ADMIN_ID} from enrolment where id = ${ids.D!}`);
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
    await tx.execute(sql`delete from refund_request where enrolment_id in ${mine}`);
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
    // A, B and D: 3 × 6,800. Collected 1,940 + 3,000 + 2,040: D's Term 3 holds 2,100, and the 60 over is not collected.
    // Pending 100 + 2,720, 1,760 and 2,040 + 2,720; not yet due 2,040 + 2,040 and none for D's paid Term 3.
    expect(d.year).toEqual({ total: 20_400, collected: 6_980, pending: 9_340, notYetDue: 4_080, overpaid: 60 });
    expect(d.year.collected + d.year.pending + d.year.notYetDue).toBe(d.year.total);
    // A's cancelled 700 in cash is in no figure
    expect(d.mode("cash")).toBe(2_040);
    expect(d.mode("pos")).toBe(5_100);
    // September and October, the latter net of the refund; nothing before the year for this institution
    expect(d.month("Sep")).toBe(2_040);
    expect(d.month("Oct")).toBe(5_000);
    expect(d.month("Before Apr")).toBe(0);
  });

  it("whatever the data, the year's fees = collected + pending + not yet due, and Pending now is the same pending", async () => {
    for (const who of [RLC_OFFICER, RZG_OFFICER, ADMIN]) {
      const f = await fees(who);
      expect(f.year.collected + f.year.pending + f.year.notYetDue).toBe(f.year.total);
      expect(f.pendingNow.amount).toBe(f.year.pending);
      // the twelve months, with "Before Apr" in front and "After Mar" behind only when there is such money
      expect(f.byMonth.map((m) => m.label).filter((l) => !/^(Before|After)/.test(l))).toHaveLength(12);
    }
  });

  it("an officer of Raiz Global sees only its own pupil", async () => {
    const d = diff(await fees(RZG_OFFICER), before.rzg!);
    // C and E: 2 × 6,800; collected 500 + 300; pending 1,540 + 2,720 and 1,740 + 2,720; not yet due 2 × 2,040
    expect(d.year).toEqual({ total: 13_600, collected: 800, pending: 8_720, notYetDue: 4_080, overpaid: 0 });
    expect(d.mode("cash")).toBe(800);
    expect(d.mode("pos")).toBe(0);
    // E's 300 was received before the year starts: its own leading column, not lost and not in April
    expect(d.month("Before Apr")).toBe(300);
    expect(d.month("Sep")).toBe(500);
    expect(d.month("Apr")).toBe(0);
    const f = await fees(RZG_OFFICER);
    expect(f.byMonth[0]!.label).toBe("Before Apr");
    expect(sum(f.byMonth.map((m) => m.amount))).toBe(sum(f.byMode.map((m) => m.amount)));
  });

  it("the super admin sees both, and the institution filter narrows to one and cannot widen the scope", async () => {
    const all = diff(await fees(ADMIN), before.admin!);
    expect(all.year).toEqual({ total: 34_000, collected: 7_780, pending: 18_060, notYetDue: 8_160, overpaid: 60 });
    const rzg = diff(await fees(ADMIN, RZG), before.rzg!);
    expect(rzg.year.total).toBe(13_600);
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
    expect(g7Row.amount - (g7Before?.amount ?? 0)).toBe(9_340);
    expect(g7Row.students - (g7Before?.students ?? 0)).toBe(3);
    // a group is an institution and a grade together
    expect(new Set(f.pendingByGrade.map((g) => `${g.institutionId}|${g.gradeId}`)).size).toBe(f.pendingByGrade.length);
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
    // the refund requests waiting follow the scope bar: D's pending request is Raiz Learning Centre's
    const waiting = (inst?: string) => pendingRefundRequests(ACCOUNTANT, inst);
    expect((await waiting(RLC)) - (await waiting(RZG))).toBeGreaterThanOrEqual(1);
    expect(await waiting(RZG)).toBe(0); // the accountant of Raiz Learning Centre does not decide Raiz Global's
    expect(await waiting(RLC)).toBe(await waiting());
    expect(await pendingRefundRequests(ADMIN, RLC)).toBeGreaterThanOrEqual(1);
    expect(await dashboardData(as("admission_officer", []))).toBeNull(); // no institution, so no year and no figures
  });
});

describe("what earlier years still owe (DR-10, Y11)", () => {
  it("counts in Pending now at its own institution, a student once, and in no other figure", async () => {
    const all = () => Promise.all([fees(RLC_OFFICER), fees(RZG_OFFICER), fees(ADMIN)]);
    const was = await all();
    ids.oldA = await owedBefore(ids.A!, RLC, 540); // A owes for this year too
    ids.oldD = await owedBefore(ids.D!, RZG, 700); // D is at Raiz Learning Centre now; the debt is Raiz Global's
    const now = await all();
    const more = now.map((f, i) => [
      f.pendingNow.amount - was[i]!.pendingNow.amount,
      f.pendingNow.students - was[i]!.pendingNow.students,
    ]);
    // Raiz Global has one more who owes; for both together A and D were counted already
    expect(more).toEqual([
      [540, 0],
      [700, 1],
      [1240, 0],
    ]);
    for (const [i, f] of now.entries()) expect({ ...f, pendingNow: 0 }).toEqual({ ...was[i]!, pendingNow: 0 });
  });
});

describe("each portal's dashboard works out its own part (ADR-052, N5)", () => {
  it("gives the figures the whole gives, and nothing of the other two", async () => {
    const whole = (await dashboardData(ADMIN))!;
    const admission = (await dashboardData(ADMIN, {}, "admission"))!;
    expect(admission.counts).toEqual(whole.counts);
    expect(admission.pastApproval).toBe(whole.pastApproval);
    expect(admission.oldestDays).toBe(whole.oldestDays);
    expect(admission.intake).toEqual(whole.intake);
    expect(admission.admissions).toBe(true);
    expect(admission.grades).toEqual([]);
    expect(admission.fees).toBeNull();

    const academics = (await dashboardData(ADMIN, {}, "academics"))!;
    expect(academics.counts).toEqual(whole.counts); // "Awaiting division" is counts.approved
    expect(academics.grades).toEqual(whole.grades);
    expect(academics.admissions).toBe(true);
    expect(academics.fees).toBeNull();

    const money = (await dashboardData(ADMIN, {}, "fees"))!;
    expect(money.fees).toEqual(whole.fees);
    expect(money.admissions).toBe(false);
    expect(money.counts.all).toBe(0);
    expect(money.grades).toEqual([]);
    expect(money.years).toEqual(whole.years);
  });

  it("keeps to one institution with the filter, as the whole does", async () => {
    const whole = (await dashboardData(ADMIN, { institutionId: RLC }))!;
    expect((await dashboardData(ADMIN, { institutionId: RLC }, "admission"))!.counts).toEqual(whole.counts);
    expect((await dashboardData(ADMIN, { institutionId: RLC }, "academics"))!.grades).toEqual(whole.grades);
    expect((await dashboardData(ADMIN, { institutionId: RLC }, "fees"))!.fees).toEqual(whole.fees);
  });

  it("a dashboard the person has no right to gives nothing", async () => {
    // no institution where they hold its right, so no year and no figure
    expect(await dashboardData(COORDINATOR, {}, "fees")).toBeNull();
    expect(await dashboardData(COORDINATOR, {}, "admission")).toBeNull();
    expect(await dashboardData(ACCOUNTANT, {}, "admission")).toBeNull();
    expect(await dashboardData(ACCOUNTANT, {}, "academics")).toBeNull();
    expect(await dashboardData(RLC_OFFICER, {}, "academics")).toBeNull();
    // and what they have a right to, they get: the officer reads fees, the coordinator allocates
    expect((await dashboardData(RLC_OFFICER, {}, "fees"))!.fees).not.toBeNull();
    expect((await dashboardData(COORDINATOR, {}, "academics"))!.admissions).toBe(true);
    expect((await dashboardData(RLC_OFFICER, {}, "admission"))!.counts).toEqual(
      (await dashboardData(RLC_OFFICER))!.counts,
    );
  });
});

describe("students by grade", () => {
  it("counts the year's enrolled students per grade and institution, in the user's scope", async () => {
    const count = (d: Awaited<ReturnType<typeof dashboardData>>, grade: string) =>
      d!.grades.find((g) => g.gradeId === grade)?.n ?? 0;
    const admin = await dashboardData(ADMIN);
    expect(count(admin, g7) - count(gradesBefore, g7)).toBe(3);
    expect(count(admin, kg1) - count(gradesBefore, kg1)).toBe(2);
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

describe("the current year is each institution's own (A8)", () => {
  let a = "";
  let b = "";
  let here = "";
  let there = "";
  const both = () => as("admission_officer", [a, b]);
  const day = (n: number) => new Date(Date.parse(today()) + n * 86_400_000).toISOString().slice(0, 10);
  beforeAll(async () => {
    [a, b] = [(await testBooks("DYA", null)).id, (await testBooks("DYB", null)).id];
    // today is in a's year; b's only year ended a month ago, so b still shows that one
    const ya = await yearAt(a, { label: "2097-2098", startDate: day(-100), endDate: day(200) });
    const yb = await yearAt(b, { label: "2096-2097", startDate: day(-400), endDate: day(-30) });
    [here, there] = [await child(a, `${TAG} Here`, ya), await child(b, `${TAG} There`, yb)];
    await yearAt(a, { label: "2098-2099", startDate: day(201), endDate: day(500), openOnForm: true });
  }, 60_000);
  afterAll(() => cleanBooks([a, b]));

  it("a person at both, whose current years differ, sees each one's own on the dashboard and in every list", async () => {
    const who = both();
    const d = (await dashboardData(who))!;
    expect(d.years.sort()).toEqual(["2096-2097", "2097-2098"]);
    expect(d.fees!.year.total).toBe(18_000); // 9,000 each
    expect((await dashboardData(who, { institutionId: b }))!.years).toEqual(["2096-2097"]);

    const years = await pickYears(who, "fee.read", {}, today());
    expect([years.value, years.differ, years.names]).toEqual(["", true, ["2098-2099", "2097-2098", "2096-2097"]]);
    const ids = [here, there].sort();
    const fees = await collectionList(who, { yearIds: years.yearIds }, today());
    expect(fees.rows.map((r) => r.id).sort()).toEqual(ids);
    expect((await studentsList(who, { yearIds: years.yearIds })).map((r) => r.id).sort()).toEqual(ids);
    const queue = await allocationQueue(as("academic_coordinator", [a, b]));
    expect(queue.rows.map((r) => r.id).sort()).toEqual(ids);
    expect(queue.years).toHaveLength(2);

    // a name picks each institution's year of that name; one institution alone opens on its own year
    const picked = await pickYears(who, "fee.read", { year: "2097-2098" }, today());
    expect((await studentsList(who, { yearIds: picked.yearIds })).map((r) => r.id)).toEqual([here]);
    expect(await pickYears(who, "fee.read", { institutionId: b }, today())).toMatchObject({
      value: "2096-2097",
      differ: false,
    });
    // an institution outside the person's own has no years for them
    expect((await pickYears(as("admission_officer", [a]), "fee.read", { institutionId: b }, today())).yearIds).toEqual(
      [],
    );
  });

  it("opening next year to parents moves nothing: in January Pending now still counts the year that runs", async () => {
    const { id } = await testBooks("DYC", null);
    try {
      const owes = await child(id); // 2027–2028
      const next = await yearAt(id, {
        label: "2028-2029",
        startDate: "2028-04-01",
        endDate: "2029-03-31",
        openOnForm: true,
      });
      await child(id, undefined, next); // already entered for next year
      const january = "2028-01-15";
      const years = await openingYears([id], january);
      expect(years.map((y) => y.label)).toEqual(["2027-2028"]);
      const yearIds = years.map((y) => y.id);
      const f = (await feeDashboard(ADMIN, { yearIds, institutionId: id }, january))!;
      expect(f.pendingNow.amount).toBe(9_000);
      expect(f.topOwing.map((r) => r.enrolmentId)).toEqual([owes]);
      // its first day comes, and the next year is the current one by itself
      expect((await openingYears([id], "2028-04-01")).map((y) => y.label)).toEqual(["2028-2029"]);
    } finally {
      await cleanBooks([id]);
    }
  });
});

// Stage 2 task 9.2: what waits for the coordinator (T1), worked out from the records as they stand.
describe("the coordinator's list (T1)", () => {
  const later = (days: number) => new Date(Date.parse(today()) + days * 864e5).toISOString().slice(0, 10);
  const logins: string[] = [];
  let a: Awaited<ReturnType<typeof testBooks>>;
  let b: typeof a;
  let year: string;

  beforeAll(async () => {
    [a, b] = [await testBooks("DNA", null), await testBooks("DNB", null)];
    year = await yearAt(a.id, { label: "Now", startDate: later(-100), endDate: later(200) });
    await yearAt(b.id, { label: "Now", startDate: later(-100), endDate: later(200) });
  });
  afterAll(async () => {
    await db()
      .delete(staffAccess)
      .where(inArray(staffAccess.institutionId, [a.id, b.id]));
    await dropLogins(logins);
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`); // neither is ever deleted
      await tx.delete(actingClassTeacher).where(eq(actingClassTeacher.institutionId, a.id));
      await tx.delete(division).where(eq(division.institutionId, a.id));
    });
    await cleanStaff([a.id, b.id]);
    await cleanBooks([a.id, b.id]);
  });

  /** A teacher of `a` with a complete staff record, and their employment. */
  async function teacher(fullName: string) {
    const employment = await testStaff(a.id, { fullName });
    const person = await personOf(employment);
    const userId = crypto.randomUUID();
    await db().execute(
      sql`insert into auth.users (id, email, aud, role) values (${userId}, ${`${userId}@example.test`}, 'authenticated', 'authenticated')`,
    );
    await withActor(SUPER, "test", async (tx) => {
      await tx.insert(userProfile).values({ userId, fullName });
      await tx.update(staffMember).set({ userId }).where(eq(staffMember.id, person));
      await tx.insert(staffAccess).values({ userId, institutionId: a.id, role: "teacher" });
    });
    logins.push(userId);
    return { person, employment };
  }
  async function room(name: string, teacherId: string) {
    const [made] = await withActor(SUPER, "test", (tx) =>
      tx.execute<{ id: string }>(sql`
        insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity, class_teacher_id, class_teacher_since)
        select ${a.id}, ${year}, program_id, id, ${name}, 20, ${teacherId}, ${today()} from grade
        where institution_id = ${a.id} limit 1 returning id`),
    );
    return made!.id;
  }
  const longLeave = (employmentId: string, fromDate: string, toDate: string) =>
    withActor(SUPER, "test", (tx) => tx.insert(staffLeave).values({ employmentId, fromDate, toDate, longLeave: true }));
  const needs = async (institutionId: string) => {
    const { classes, toName } = await officeNeeds(institutionId, today());
    return teacherNeeds(institutionId, classes, toName);
  };
  const lines = async (institutionId: string) => (await needs(institutionId)).map((n) => [n.tag, n.text]);
  const coordinator = (at: string) => authUserFor(OFFICER, "academic_coordinator", at);

  it("a teacher who leaves puts No teacher on it at once; reading the bell takes nothing off; naming one does", async () => {
    const gone = await teacher("Gone Example");
    const next = await teacher("Next Example");
    const id = await room("T1-A", gone.person);
    expect(await lines(a.id)).toEqual([]);

    const leaving = leavingInput.parse({ lastDay: later(-1), reason: "resigned" });
    expect(code(await removeStaff(SUPER, gone.employment, leaving))).toBe("ok");
    const found = await lines(a.id);
    expect(found).toEqual([["No teacher", expect.stringContaining("T1-A has no class teacher")]]);
    await readBellTo(OFFICER, new Date());
    expect(await lines(a.id)).toEqual(found);
    expect(await lines(b.id)).toEqual([]);

    await withActor(SUPER, "test", (tx) =>
      tx.update(division).set({ classTeacherId: next.person, classTeacherSince: today() }).where(eq(division.id, id)),
    );
    expect(await lines(a.id)).toEqual([]);
  });

  it("an acting teacher is named through the action, by this institution's coordinator only", async () => {
    const [away, soon, stand] = [
      await teacher("Away Example"),
      await teacher("Soon Example"),
      await teacher("Stand Example"),
    ];
    const now = await room("T1-B", away.person);
    const then = await room("T1-C", soon.person);
    await longLeave(away.employment, today(), later(10));
    await longLeave(soon.employment, later(30), later(60));
    await longLeave(soon.employment, later(90), later(120)); // a second one, with an acting teacher of its own

    let t1 = await academicsToday(a.id, today());
    // also for the leaves to come, from the day each is entered (T4)
    expect(await lines(a.id)).toEqual(
      ["Away", "Soon", "Soon"].map((n) => ["To name", expect.stringMatching(`T1-[BC]: ${n} Example is on long leave`)]),
    );
    expect(t1.away.map((l) => [l.name, l.long, l.decision])).toEqual([["Away Example", true, null]]);
    expect(t1.away[0]!.classTeacherOf).toContain("T1-B");
    expect(t1.coming.map((l) => l.name)).toEqual(["Soon Example", "Soon Example"]);
    expect(t1.coming[0]!.text).toMatch(/^On long leave .+ to .+\. Nobody acts for .+T1-C yet$/);
    expect(t1.toName.map((r) => r.divisionId)).toEqual([now, then, then]);
    expect(new Set(t1.toName.map((r) => r.leaveId)).size).toBe(3);
    const other = await academicsToday(b.id, today());
    expect([other.classes, other.away, other.coming, other.toName]).toEqual([[], [], [], []]);

    const form = new FormData();
    form.set("staffId", stand.person);
    const name = (r: (typeof t1.toName)[number]) =>
      nameActingTeacherAction(r.institutionId, r.divisionId, r.leaveId, undefined, form);
    session.user = coordinator(b.id);
    expect(code(await name(t1.toName[0]!))).toBe("not_found");
    session.user = coordinator(a.id);
    // the last one alone: the first of the same class still waits
    expect(code(await name(t1.toName[2]!))).toBe("ok");
    expect((await academicsToday(a.id, today())).toName.map((r) => r.leaveId)).toEqual(t1.toName.slice(0, 2).map((r) => r.leaveId)); // prettier-ignore
    for (const r of t1.toName.slice(0, 2)) expect(code(await name(r))).toBe("ok");

    expect(await lines(a.id)).toEqual([]);
    t1 = await academicsToday(a.id, today());
    expect(t1.toName).toEqual([]);
    expect(t1.coming[0]!.text).toMatch(/Stand Example acts for .+T1-C$/);

    // the acting teacher leaves: each line is back, and new to who read the bell before (DR-56)
    const read = new Date();
    const leaving = leavingInput.parse({ lastDay: later(-1), reason: "resigned" });
    expect(code(await removeStaff(SUPER, stand.employment, leaving))).toBe("ok");
    const back = await needs(a.id);
    expect(back.map((n) => [n.tag, n.at > read])).toEqual(Array(3).fill(["To name", true]));
  });

  it("a long leave over the turn of a school year asks for an acting teacher for the class of each year", async () => {
    const [over, stand] = [await teacher("Over Example"), await teacher("Second Example")];
    const first = await room("T1-D", over.person);
    const following = await yearAt(a.id, { label: "Next", startDate: later(201), endDate: later(500) });
    const [second] = await withActor(SUPER, "test", (tx) =>
      tx.execute<{ id: string }>(sql`
        insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity, class_teacher_id, class_teacher_since)
        select ${a.id}, ${following}, program_id, id, 'T1-E', 20, ${over.person}, ${later(201)} from grade
        where institution_id = ${a.id} limit 1 returning id`),
    );
    await longLeave(over.employment, later(150), later(250));
    const asked = async () => (await academicsToday(a.id, today())).toName.filter((t) => t.staffId === over.person);
    session.user = coordinator(a.id);
    const form = new FormData();
    form.set("staffId", stand.person);
    for (const divisionId of [first, second!.id]) {
      const [t, ...more] = await asked();
      expect([t!.divisionId, more]).toEqual([divisionId, []]);
      expect(code(await nameActingTeacherAction(a.id, t!.divisionId, t!.leaveId, undefined, form))).toBe("ok");
    }
    expect(await asked()).toEqual([]);
  });
});
