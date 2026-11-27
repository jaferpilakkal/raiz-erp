import "./setup";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aisha } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { nextNumber } from "@/lib/db/numbers";
import { discount, division, feePlan, feePlanLine, institution, payment, termEntry } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { collectInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { gradeId, JUNIOR, RLC, RZG, YEAR } from "./forms";
import { assertMoneyHeld } from "./money";

// M12 task 4: collectPayment on fictional pupils with Aisha's plan (Terms 3,317 · 3,622 · 2,716). `today` and the
// instant of the write are passed in, so the dates are the school year's, not the machine's.
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m12col-${Date.now()}`;
const TODAY = "2027-11-15";
const NOW = new Date("2027-11-15T10:00:00+04:00");
// the seed has no accountant account: a profile that exists stands in for the money's FK, the role is what authorize reads
const as = (role: AuthUser["role"], institutionIds: string[]): AuthUser => ({
  id: ADMIN_ID,
  role,
  isActive: true,
  institutionIds,
});
const ACCOUNTANT = as("accountant", [RLC]);
const SUPER = as("super_admin", []);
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
      frozenAt: new Date(),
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
const entries = async (enrolmentId: string) =>
  (
    await db()
      .select()
      .from(termEntry)
      .where(eq(termEntry.enrolmentId, enrolmentId))
      .orderBy(termEntry.createdAt, termEntry.term)
  ).map((e) => [e.term, e.amount]);
const seqOf = (no: string) => Number(no.slice(-4));
const setTrn = (trn: string | null) =>
  withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn }).where(eq(institution.id, RLC)));
const clearCounter = () =>
  db().execute(sql`delete from number_counter where institution_id = ${RLC} and academic_year_id = ${YEAR}`);

/** Term 1 paid 3,317 and Term 2 paid 2,000: what Aisha has paid before the cases below. */
async function aishaPaid(label: string) {
  const id = await pupil(label);
  expect(await pay(ACCOUNTANT, id, 3317, { receivedOn: "2027-04-10" })).toMatchObject({
    ok: true,
    split: [3317, 0, 0],
  });
  expect(await pay(ACCOUNTANT, id, 2000, { receivedOn: "2027-09-05", reference: "POS-2" })).toMatchObject({
    ok: true,
    split: [0, 2000, 0],
  });
  return id;
}

let trn: string | null;
beforeAll(async () => {
  [{ trn }] = await db().select({ trn: institution.trn }).from(institution).where(eq(institution.id, RLC));
  await setTrn("100000000000003"); // fictional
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
    // with triggers off the plan's cascade does not run
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from discount where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from fee_plan where id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from division where id = ${div}`);
  });
  await clearCounter();
  await setTrn(trn);
});

describe("collectInput", () => {
  const ok = { enrolmentId: crypto.randomUUID(), amount: "1622", mode: "pos", reference: "x", receivedOn: TODAY };
  it("takes whole dirhams, and needs a reference unless Cash and a note for Other", () => {
    expect(collectInput.safeParse(ok).data).toMatchObject({ amount: 1622 });
    for (const bad of [
      { amount: "1,622" },
      { amount: "0" },
      { amount: 10_000_000 },
      { amount: 5.5 },
      { reference: " " },
      { mode: "other" },
      { receivedOn: "15/11/2027" },
    ])
      expect(collectInput.safeParse({ ...ok, ...bad }).success).toBe(false);
    expect(collectInput.safeParse({ ...ok, mode: "cash", reference: "" }).success).toBe(true);
    expect(collectInput.safeParse({ ...ok, mode: "other", note: " Cheque " }).data).toMatchObject({ note: "Cheque" });
  });
});

describe("collectPayment (plan M12 decisions 3-8)", () => {
  it("Aisha pays 1,622 by POS: one payment with its VAT split, one Term 2 entry, a T2 receipt, Term 2 fully paid", async () => {
    const id = await aishaPaid("A");
    const r = await pay(ACCOUNTANT, id, 1622);
    expect(r).toMatchObject({ ok: true, split: [0, 1622, 0] });
    if (!r.ok) throw new Error();
    expect(r.receiptNo).toMatch(/^RLC-T2-2027-\d{4}$/);
    const [p] = await db().select().from(payment).where(eq(payment.id, r.paymentId));
    expect(p).toMatchObject({ amount: 1622, beforeVatFils: 154476, vatFils: 7724, mode: "pos", createdBy: ADMIN_ID });
    expect((await entries(id)).slice(-1)).toEqual([[2, 1622]]);
    expect(await db().select().from(termEntry).where(eq(termEntry.paymentId, r.paymentId))).toHaveLength(1);
    await assertMoneyHeld(id);
    // Terms 1 and 2 are paid in full, so what is left (Term 3, 2,716) is the whole balance
    expect(await pay(ACCOUNTANT, id, 2717)).toEqual({ ok: false, code: "over_balance" });
    expect(await pay(ACCOUNTANT, id, 2716)).toMatchObject({ ok: true, split: [0, 0, 2716] });
    expect(await pay(ACCOUNTANT, id, 1)).toEqual({ ok: false, code: "over_balance" });
    await assertMoneyHeld(id);
  });

  it("3,000 against 1,622 owed puts 1,622 in Term 2 and 1,378 in Term 3", async () => {
    const id = await aishaPaid("B");
    expect(await pay(ACCOUNTANT, id, 3000)).toMatchObject({ ok: true, split: [0, 1622, 1378] });
    expect((await entries(id)).slice(-2)).toEqual([
      [2, 1622],
      [3, 1378],
    ]);
    await assertMoneyHeld(id);
  });

  it("refuses over the year's balance, a date after today and a missing TRN, and takes no number for them", async () => {
    const id = await aishaPaid("C");
    const first = (await nextNumber(RLC, "receipt", YEAR, TODAY))!;
    expect(await pay(ACCOUNTANT, id, 4339)).toEqual({ ok: false, code: "over_balance" }); // balance is 4,338
    const tomorrow = { mode: "cash", reference: "", receivedOn: "2027-11-16" };
    expect(await pay(ACCOUNTANT, id, 100, tomorrow)).toEqual({ ok: false, code: "invalid" });
    await setTrn(null);
    expect(await pay(ACCOUNTANT, id, 100)).toEqual({ ok: false, code: "no_trn" });
    await setTrn("  ");
    expect(await pay(ACCOUNTANT, id, 100)).toEqual({ ok: false, code: "no_trn" });
    await setTrn("100000000000003");
    expect(await nextNumber(RLC, "receipt", YEAR, TODAY)).toBe(first);
    expect(await pay(ACCOUNTANT, id, 100)).toMatchObject({ ok: true, receiptNo: first });
    await assertMoneyHeld(id);
  });

  it("two collectors at once for two students get consecutive numbers", async () => {
    const [a, b] = [await pupil("D"), await pupil("E")];
    const first = seqOf((await nextNumber(RLC, "receipt", YEAR, TODAY))!);
    const rs = await Promise.all([pay(ACCOUNTANT, a, 1000), pay(SUPER, b, 1000)]);
    expect(rs.map((r) => (r.ok ? seqOf(r.receiptNo) : -1)).sort()).toEqual([first, first + 1]);
    await assertMoneyHeld(a);
    await assertMoneyHeld(b);
  });

  it("two at once for one student whose balance covers one: one is taken, the other is over_balance", async () => {
    const id = await pupil("F");
    expect(await pay(ACCOUNTANT, id, 8655)).toMatchObject({ ok: true }); // balance 1,000 left of 9,655
    const rs = await Promise.all([pay(ACCOUNTANT, id, 1000), pay(SUPER, id, 1000)]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok)).toEqual([{ ok: false, code: "over_balance" }]);
    await assertMoneyHeld(id);
  });

  it("who may collect: accountant and super admin; the officer until a division is set; not the coordinator or another centre", async () => {
    const open = await pupil("G");
    const placed = await pupil("H", true);
    expect(await pay(ACCOUNTANT, open, 100)).toMatchObject({ ok: true });
    expect(await pay(SUPER, open, 100)).toMatchObject({ ok: true });
    expect(await pay(OFFICER, open, 100)).toMatchObject({ ok: true });
    expect(await pay(ACCOUNTANT, placed, 100)).toMatchObject({ ok: true });
    expect(await pay(SUPER, placed, 100)).toMatchObject({ ok: true });
    const refused = { ok: false, code: "out_of_scope" };
    expect(await pay(OFFICER, placed, 100)).toEqual(refused);
    expect(await pay(as("academic_coordinator", [RLC]), open, 100)).toEqual(refused);
    expect(await pay(as("accountant", [RZG]), open, 100)).toEqual(refused);
    expect(await pay({ ...ACCOUNTANT, isActive: false }, open, 100)).toEqual(refused);
    expect(await pay(ACCOUNTANT, crypto.randomUUID(), 100)).toEqual(refused);
    await assertMoneyHeld(open);
    await assertMoneyHeld(placed);
  });
});
