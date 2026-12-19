import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aisha, frozenPlan } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { discount, division, feePlan, feePlanLine, institution } from "@/lib/db/schema";
import { computeFeePlan } from "@/lib/fees";
import { collectInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { gradeId, JUNIOR, RLC, YEAR, YEARS } from "./forms";
import { assertMoneyHeld } from "./money";
import { collectionList, studentFees } from "@/lib/db/collection";
import { exportPending } from "@/lib/workflows/collection/export";

// M12 task 5: paid in the lists after collectPayment, fictional pupils with Aisha's plan (Terms 3,317 · 3,622 · 2,716). `today` and the
// instant of the write are passed in, so the dates are the school year's, not the machine's.
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m12paid-${Date.now()}`;
const TODAY = "2027-11-15";
const NOW = new Date("2027-11-15T10:00:00+04:00");
// the seed has no accountant account: a profile that exists stands in for the money's FK, the role is what authorize reads
const as = (role: Role, institutionIds: string[]): AuthUser => ({
  id: ADMIN_ID,
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
});
const COLLECTOR = as("admission_officer", [RLC]);

let div = "";
const made: string[] = [];
async function pupil(label: string, withDivision = false) {
  const plan = computeFeePlan(aisha);
  const g7 = await gradeId("GRADE-7");
  const [fp] = await db()
    .insert(feePlan)
    .values({
      institutionId: RLC,
      academicYearId: YEAR,
      gradeId: g7,
      admissionType: "re_registration",
      ...frozenPlan(),
    })
    .returning();
  await db()
    .insert(feePlanLine)
    .values(
      plan.lines.map((l, i) => ({
        feePlanId: fp!.id,
        kind: l.kind === "tuition" ? ("tuition" as const) : ("adhoc" as const),
        label: l.label,
        chargeBasis: l.basis,
        amount: l.amount,
        standardAmount: l.kind === "tuition" ? l.amount : null,
        sortOrder: i,
        monthMask: l.months,
        term: l.term ?? null,
      })),
    );
  await db()
    .insert(discount)
    .values(
      aisha.discounts!.map((d) => ({
        feePlanId: fp!.id,
        kind: d.kind,
        name: d.name,
        percent: d.percent,
        flatAmount: d.flat,
        createdBy: ADMIN_ID,
      })),
    );
  const [r] = await db().execute<{ id: string }>(sql`
    with s as (insert into student (admission_no, full_name, dob, gender, status)
      values (${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2015-01-01', 'girl', 'active') returning id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status, division_id)
    select s.id, ${YEAR}, ${RLC}, ${JUNIOR}, ${g7}, 're_registration', '2027-04-01', ${fp!.id},
      ${withDivision ? "enrolled" : "approved"}::enrolment_status, ${withDivision ? div : null}::uuid from s returning id`);
  made.push(r!.id);
  return r!.id;
}

const pay = (who: AuthUser, enrolmentId: string, amount: number, over: Record<string, unknown> = {}) =>
  collectPayment(
    who,
    collectInput.parse({ enrolmentId, amount, mode: "pos", reference: "POS-1", receivedOn: TODAY, ...over }),
    TODAY,
    NOW,
  );
let trn: string | null;
const setTrn = (v: string | null) => db().update(institution).set({ trn: v }).where(eq(institution.id, RLC));
const clearCounter = () =>
  db().execute(sql`delete from number_counter where institution_id = ${RLC} and academic_year_id = ${YEAR}`);
beforeAll(async () => {
  [{ trn }] = await db().select({ trn: institution.trn }).from(institution).where(eq(institution.id, RLC));
  await setTrn("100000000000003"); // fictional; a receipt needs it
  await clearCounter();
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
  const mine = sql`(${sql.join(
    made.map((m) => sql`${m}::uuid`),
    sql`, `,
  )})`;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // money rows are insert-only by trigger
    await tx.execute(sql`delete from term_entry where enrolment_id in ${mine}`);
    await tx.execute(sql`delete from payment where enrolment_id in ${mine}`);
    await tx.execute(sql`create temp table gone on commit drop as
      select student_id, fee_plan_id from enrolment where id in ${mine}`);
    await tx.execute(sql`delete from enrolment where id in ${mine}`);
    await tx.execute(sql`delete from student where id in (select student_id from gone)`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from discount where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from fee_plan where id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from division where id = ${div}`);
  });
  await clearCounter();
  await setTrn(trn);
  await db().execute(sql`delete from export_log where actor_user_id = ${ADMIN_ID} and what = 'fee_pending_csv'`);
});

const list = (payment: "pending" | "paid" | "all") =>
  collectionList(COLLECTOR, { yearIds: YEARS, divisionId: div, payment }, TODAY);

describe("paid in the lists (plan M12 decision 14)", () => {
  it("follows each payment: terms, pending, filters, counts, CSV and F2", async () => {
    const id = await pupil("A", true);
    const other = await pupil("B", true); // pays nothing
    const row = async () => (await list("all")).rows.find((r) => r.id === id)!;
    const cells = async () => (await row()).terms.map((t) => [t.paid, t.state]);

    expect(await cells()).toEqual([
      [0, "Unpaid"],
      [0, "Unpaid"],
      [0, "Not due"],
    ]);
    expect((await row()).pending).toBe(6939);

    expect(await pay(COLLECTOR, id, 3317)).toMatchObject({ ok: true });
    expect(await cells()).toEqual([
      [3317, "Paid"],
      [0, "Unpaid"],
      [0, "Not due"],
    ]);
    expect((await row()).pending).toBe(3622);
    // the monthly view (ADR-041): Term 1 is paid; to September she owes Term 2's first month, 526 + 380
    const toMonth = async (month: string, payment?: "pending" | "paid") =>
      (await collectionList(COLLECTOR, { yearIds: YEARS, divisionId: div, month, payment }, TODAY)).rows;
    const due = async (month: string) => (await toMonth(month)).find((r) => r.id === id)!.pending;
    const months = ["2027-06", "2027-09", "2027-10", "2027-12", "2028-03"];
    const owed = [];
    for (const month of months) owed.push(await due(month));
    expect(owed).toEqual([0, 906, 1812, 3622, 6338]);

    expect(await pay(COLLECTOR, id, 2000, { reference: "POS-2" })).toMatchObject({ ok: true });
    expect(await cells()).toEqual([
      [3317, "Paid"],
      [2000, "Part paid"],
      [0, "Not due"],
    ]);
    expect((await row()).pending).toBe(1622);
    expect((await list("pending")).rows.map((r) => r.id).sort()).toEqual([id, other].sort());
    expect((await list("paid")).rows).toHaveLength(0);
    // 2,000 of Term 2 covers September and October (1,812): paid up to October, 717 short to November
    expect([await due("2027-09"), await due("2027-10"), await due("2027-11")]).toEqual([0, 0, 717]);
    expect((await toMonth("2027-10", "paid")).map((r) => r.id)).toEqual([id]);
    expect((await toMonth("2027-10", "pending")).map((r) => r.id)).toEqual([other]);
    expect((await toMonth("2027-11", "pending")).map((r) => r.id).sort()).toEqual([id, other].sort());
    const f = (await studentFees(COLLECTOR, id, TODAY))!;
    expect(f.terms.map((t) => [t.paid, t.state])).toEqual([
      [3317, "Paid"],
      [2000, "Part paid"],
      [0, "Not due"],
    ]);
    expect(f.year).toMatchObject({ total: 9655, paid: 5317, dueNow: 1622 });

    expect(await pay(COLLECTOR, id, 1622, { reference: "POS-3" })).toMatchObject({ ok: true });
    expect(await cells()).toEqual([
      [3317, "Paid"],
      [3622, "Paid"],
      [0, "Not due"],
    ]);
    expect((await row()).pending).toBe(0);
    expect((await list("pending")).rows.map((r) => r.id)).toEqual([other]);
    expect((await list("paid")).rows.map((r) => r.id)).toEqual([id]);
    expect((await list("all")).counts).toMatchObject({ pending: 1, paid: 1, all: 2 });

    const csv = (
      await exportPending(COLLECTOR, { yearIds: YEARS, divisionId: div, payment: "pending" }, TODAY)
    ).toString();
    expect(csv).toContain(`${TAG.toUpperCase()}-B,`); // still owes
    expect(csv).not.toContain(`${TAG.toUpperCase()}-A,`);
    const all = (await exportPending(COLLECTOR, { yearIds: YEARS, divisionId: div }, TODAY)).toString();
    expect(all.split("\r\n").find((l) => l.includes(`${TAG.toUpperCase()}-A,`))).toMatch(
      /,3317,3317,0,3622,3622,0,2716,0,0,0$/,
    );

    // Q23 A: Term 3 paid before it is due reads Paid, and the student stays in Nothing due
    expect(await pay(COLLECTOR, id, 2716, { reference: "POS-4" })).toMatchObject({ ok: true });
    expect(await cells()).toEqual([
      [3317, "Paid"],
      [3622, "Paid"],
      [2716, "Paid"],
    ]);
    expect((await list("paid")).rows.map((r) => r.id)).toEqual([id]);
    await assertMoneyHeld(id);
  });
});
