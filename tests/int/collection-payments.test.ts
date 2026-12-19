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
import { gradeId, JUNIOR, RLC, YEAR } from "./forms";
import { assertMoneyHeld } from "./money";
import { owedFor, studentFees, studentPayments } from "@/lib/db/collection";

// M12 task 7: F2's payments and F3's figures after collectPayment, fictional pupils with Aisha's plan (Terms 3,317 · 3,622 · 2,716). `today` and the
// instant of the write are passed in, so the dates are the school year's, not the machine's.
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m12pay-${Date.now()}`;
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
const OFFICER = as("admission_officer", [RLC]);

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
    await tx.execute(sql`delete from document where enrolment_id in ${mine}`);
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
});

describe("studentPayments and owedFor (plan M12 task 7)", () => {
  it("lists payments newest first with their terms, taker and receipt, and feeds F2's activity; owedFor follows the ledger", async () => {
    const id = await pupil("A");
    expect(await studentPayments(id)).toEqual([]);
    expect(await owedFor(COLLECTOR, id, TODAY)).toMatchObject({
      institutionId: RLC,
      balance: 9655,
      dueNow: 6939,
      terms: [
        { n: 1, owed: 3317, due: true, dueFrom: "2027-04-01" },
        { n: 2, owed: 3622, due: true, dueFrom: "2027-09-01" },
        { n: 3, owed: 2716, due: false, dueFrom: "2028-01-01" },
      ],
    });

    expect(await pay(COLLECTOR, id, 3317, { receivedOn: "2027-04-10" })).toMatchObject({ ok: true });
    const second = await pay(COLLECTOR, id, 4000, { receivedOn: "2027-11-01", mode: "cash", reference: "" });
    if (!second.ok) throw new Error("second payment refused");
    const rows = await studentPayments(id);
    expect(rows.map((r) => [r.receivedOn, r.mode, r.reference, r.amount, r.terms])).toEqual([
      [
        "2027-11-01",
        "cash",
        null,
        4000,
        [
          { term: 2, amount: 3622 },
          { term: 3, amount: 378 },
        ],
      ],
      ["2027-04-10", "pos", "POS-1", 3317, [{ term: 1, amount: 3317 }]],
    ]);
    expect(rows[0]).toMatchObject({ receiptNo: second.receiptNo, documentId: second.documentId });
    expect(rows[0]!.takenBy).toBeTruthy();

    const o = (await owedFor(COLLECTOR, id, TODAY))!;
    expect(o.terms.map((t) => t.owed)).toEqual([0, 0, 2338]);
    expect(o).toMatchObject({ balance: 2338, dueNow: 0 });

    const f = (await studentFees(COLLECTOR, id, TODAY))!;
    expect(f.payments).toHaveLength(2);
    expect(f.paidThisYear).toBe(7317);
    // 378 paid ahead into Term 3, not yet due, leaves 2,338 still to come (Codex on #63)
    expect(f.year).toEqual({ total: 9655, paid: 7317, dueNow: 0, toCome: 2338 });
    const lines = f.activity.map((a) => a.title);
    expect(lines).toContain(`collected 4,000 · Cash · ${second.receiptNo}`);
    expect(lines.indexOf(`collected 4,000 · Cash · ${second.receiptNo}`)).toBeLessThan(
      lines.findIndex((t) => t?.startsWith("collected 3,317")),
    );
    await assertMoneyHeld(id);
  });

  it("is empty for a pupil with no payments, and owedFor refuses outside the user's scope", async () => {
    const open = await pupil("B");
    const placed = await pupil("C", true);
    expect(await studentPayments(open)).toEqual([]);
    expect(await owedFor(OFFICER, open, TODAY)).not.toBeNull();
    expect(await owedFor(OFFICER, placed, TODAY)).not.toBeNull(); // changed: the officer keeps the student once a division is set
    expect(await owedFor(as("academic_coordinator", [RLC]), open, TODAY)).toBeNull();
    expect(await owedFor(as("accountant", []), open, TODAY)).toBeNull();
    expect(await owedFor(COLLECTOR, crypto.randomUUID(), TODAY)).toBeNull();
  });
});
