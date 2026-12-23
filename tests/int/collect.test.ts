import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aisha, aprilYear, frozenPlan } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { nextNumber, seriesYear } from "@/lib/db/numbers";
import {
  academicYear,
  discount,
  division,
  enrolment,
  feePlan,
  feePlanLine,
  institution,
  numberCounter,
  payment,
  termEntry,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { collectInput } from "@/lib/validators/collection";
import { allocateDivision } from "@/lib/workflows/divisions";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { gradeId, JUNIOR, RLC, RZG, waiterFor, YEAR } from "./forms";
import { assertMoneyHeld, clearNumbers } from "./money";

// M12 task 4: collectPayment on fictional pupils with Aisha's plan (Terms 3,317 · 3,622 · 2,716). `today` and the
// instant of the write are passed in, so the dates are the school year's, not the machine's.
const COORD_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // the seeded RLC coordinator
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m12col-${Date.now()}`;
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
    with f as (insert into family default values returning id),
    s as (insert into student (family_id, admission_no, full_name, dob, gender, status)
      values ((select id from f), ${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2015-01-01', 'girl', 'active') returning id)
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
const nextReceipt = async () => nextNumber((await seriesYear(db(), RLC, TODAY))!, "receipt", TODAY);
const seqOf = (no: string) => Number(no.slice(-4));
const setTrn = (trn: string | null) =>
  withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn }).where(eq(institution.id, RLC)));

/** Term 1 paid 3,317 and Term 2 paid 2,000: what Aisha has paid before the cases below. */
async function aishaPaid(label: string) {
  const id = await pupil(label);
  expect(await pay(COLLECTOR, id, 3317, { receivedOn: "2027-04-10" })).toMatchObject({
    ok: true,
    split: [3317, 0, 0],
  });
  expect(await pay(COLLECTOR, id, 2000, { receivedOn: "2027-09-05", reference: "POS-2" })).toMatchObject({
    ok: true,
    split: [0, 2000, 0],
  });
  return id;
}

let trn: string | null;
beforeAll(async () => {
  [{ trn }] = await db().select({ trn: institution.trn }).from(institution).where(eq(institution.id, RLC));
  await setTrn("100000000000003"); // fictional
  await clearNumbers(RLC);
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
  await clearNumbers(RLC);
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
    const r = await pay(COLLECTOR, id, 1622);
    expect(r).toMatchObject({ ok: true, split: [0, 1622, 0] });
    if (!r.ok) throw new Error();
    expect(r.receiptNo).toMatch(/^RLC-T2-2027-\d{4}$/);
    const [p] = await db().select().from(payment).where(eq(payment.id, r.paymentId));
    expect(p).toMatchObject({ amount: 1622, beforeVatFils: 154476, vatFils: 7724, mode: "pos", createdBy: ADMIN_ID });
    expect((await entries(id)).slice(-1)).toEqual([[2, 1622]]);
    expect(await db().select().from(termEntry).where(eq(termEntry.paymentId, r.paymentId))).toHaveLength(1);
    await assertMoneyHeld(id);
    // Terms 1 and 2 are paid in full, so what is left (Term 3, 2,716) is the whole balance
    expect(await pay(COLLECTOR, id, 2717)).toEqual({ ok: false, code: "over_balance" });
    expect(await pay(COLLECTOR, id, 2716)).toMatchObject({ ok: true, split: [0, 0, 2716] });
    expect(await pay(COLLECTOR, id, 1)).toEqual({ ok: false, code: "over_balance" });
    await assertMoneyHeld(id);
  });

  it("3,000 against 1,622 owed puts 1,622 in Term 2 and 1,378 in Term 3", async () => {
    const id = await aishaPaid("B");
    expect(await pay(COLLECTOR, id, 3000)).toMatchObject({ ok: true, split: [0, 1622, 1378] });
    expect((await entries(id)).slice(-2)).toEqual([
      [2, 1622],
      [3, 1378],
    ]);
    await assertMoneyHeld(id);
  });

  it("refuses over the year's balance, a date after today and a missing TRN, and takes no number for them", async () => {
    const id = await aishaPaid("C");
    const first = (await nextReceipt())!;
    expect(await pay(COLLECTOR, id, 4339)).toEqual({ ok: false, code: "over_balance" }); // balance is 4,338
    const tomorrow = { mode: "cash", reference: "", receivedOn: "2027-11-16" };
    expect(await pay(COLLECTOR, id, 100, tomorrow)).toEqual({ ok: false, code: "invalid" });
    await setTrn(null);
    expect(await pay(COLLECTOR, id, 100)).toEqual({ ok: false, code: "no_trn" });
    await setTrn("  ");
    expect(await pay(COLLECTOR, id, 100)).toEqual({ ok: false, code: "no_trn" });
    await setTrn("100000000000003");
    expect(await nextReceipt()).toBe(first);
    expect(await pay(COLLECTOR, id, 100)).toMatchObject({ ok: true, receiptNo: first });
    await assertMoneyHeld(id);
  });

  it("two collectors at once for two students get consecutive numbers", async () => {
    const [a, b] = [await pupil("D"), await pupil("E")];
    const first = seqOf((await nextReceipt())!);
    const rs = await Promise.all([pay(COLLECTOR, a, 1000), pay(SUPER, b, 1000)]);
    expect(rs.map((r) => (r.ok ? seqOf(r.receiptNo) : -1)).sort((a, b) => a - b)).toEqual([first, first + 1]);
    await assertMoneyHeld(a);
    await assertMoneyHeld(b);
  });

  it("two at once for one student whose balance covers one: one is taken, the other is over_balance", async () => {
    const id = await pupil("F");
    expect(await pay(COLLECTOR, id, 8655)).toMatchObject({ ok: true }); // balance 1,000 left of 9,655
    const rs = await Promise.all([pay(COLLECTOR, id, 1000), pay(SUPER, id, 1000)]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok)).toEqual([{ ok: false, code: "over_balance" }]);
    await assertMoneyHeld(id);
  });

  it("who may collect: the officer, also once a division is set, and super admin; not the accountant, the coordinator or another centre", async () => {
    const open = await pupil("G");
    const placed = await pupil("H", true);
    expect(await pay(COLLECTOR, open, 100)).toMatchObject({ ok: true });
    expect(await pay(SUPER, open, 100)).toMatchObject({ ok: true });
    expect(await pay(OFFICER, open, 100)).toMatchObject({ ok: true });
    expect(await pay(COLLECTOR, placed, 100)).toMatchObject({ ok: true });
    expect(await pay(SUPER, placed, 100)).toMatchObject({ ok: true });
    const refused = { ok: false, code: "out_of_scope" };
    // changed with the owner's decision of 7 Dec 2026: the officer collects the whole year, and the accountant not at all
    expect(await pay(OFFICER, placed, 100)).toMatchObject({ ok: true });
    expect(await pay(as("accountant", [RLC]), open, 100)).toEqual(refused);
    expect(await pay(as("admission_officer", [RZG]), open, 100)).toEqual(refused);
    expect(await pay(as("academic_coordinator", [RLC]), open, 100)).toEqual(refused);
    expect(await pay({ ...COLLECTOR, isActive: false }, open, 100)).toEqual(refused);
    expect(await pay(COLLECTOR, crypto.randomUUID(), 100)).toEqual(refused);
    await assertMoneyHeld(open);
    await assertMoneyHeld(placed);
  });

  it("a plan save in flight holds the payment back until it commits: the payment is judged by the new totals", async () => {
    const id = await pupil("R");
    const [{ feePlanId }] = await db()
      .select({ feePlanId: enrolment.feePlanId })
      .from(enrolment)
      .where(eq(enrolment.id, id));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let held!: () => void;
    const holding = new Promise<void>((r) => (held = r));
    // what a screen 6 save does: change the plan's rows (an officer discount of 50%), then bump the plan, committing at the end
    const save = withActor(ADMIN_ID, "test", async (tx) => {
      await tx.execute(
        sql`update discount set percent = 50, flat_amount = 0 where fee_plan_id = ${feePlanId} and kind = 'officer'`,
      );
      await tx.execute(sql`update fee_plan set version = version + 1 where id = ${feePlanId}`);
      held();
      await gate;
    });
    await holding;
    const collecting = pay(COLLECTOR, id, 9655); // the whole balance before the save
    try {
      expect(await waiterFor(sql`locktype = 'transactionid'`)).not.toBeNull(); // it waits for the save, not reads around it
    } finally {
      release();
    }
    await save;
    expect(await collecting).toEqual({ ok: false, code: "over_balance" });
    await assertMoneyHeld(id);
  });

  it("a plan that is not frozen has nothing to collect", async () => {
    const id = await pupil("U");
    await db().execute(
      sql`update fee_plan set frozen_at = null where id = (select fee_plan_id from enrolment where id = ${id})`,
    );
    expect(await pay(COLLECTOR, id, 100)).toEqual({ ok: false, code: "over_balance" });
  });

  it("the officer collects, the coordinator allocates a division, and the officer's next collect still goes through", async () => {
    const id = await pupil("W");
    expect(await pay(OFFICER, id, 100)).toMatchObject({ ok: true });
    expect(await allocateDivision(COORD_ID, { divisionId: div, enrolment: [id] })).toMatchObject({ ok: true });
    expect(await pay(OFFICER, id, 100)).toMatchObject({ ok: true }); // changed: was refused once a division is set
    await assertMoneyHeld(id);
  });

  it("the officer collects for a withdrawn student too; the accountant's collect is refused", async () => {
    const id = await pupil("V");
    await db().execute(
      sql`update enrolment set status = 'withdrawn', status_reason = 'Fictional', status_effective_date = '2027-06-01' where id = ${id}`,
    );
    expect(await pay(as("accountant", [RLC]), id, 100)).toEqual({ ok: false, code: "out_of_scope" });
    expect(await pay(OFFICER, id, 100)).toMatchObject({ ok: true });
    await assertMoneyHeld(id);
  });

  it("a receipt is in the series of the year the money is received in, whichever year it is for (A6)", async () => {
    const id = await pupil("Z"); // a child of 2027–2028
    const dates = { label: "2028-2029", startDate: "2028-04-01", endDate: "2029-03-31" };
    const [next] = await withActor(ADMIN_ID, "test", (tx) =>
      tx
        .insert(academicYear)
        .values({ ...aprilYear, institutionId: RLC, ...dates })
        .returning({ id: academicYear.id }),
    );
    try {
      const early = await pay(COLLECTOR, id, 100, { receivedOn: "2027-03-28" });
      expect(early).toMatchObject({ ok: true, receiptNo: "RLC-T3-2026-0001" });
      const day = "2028-05-10"; // a debt of 2027–2028, paid in the next year
      const input = collectInput.parse({ enrolmentId: id, amount: 100, mode: "cash", receivedOn: day });
      const late = await collectPayment(COLLECTOR, input, day, new Date(`${day}T10:00:00+04:00`));
      expect(late).toMatchObject({ ok: true, receiptNo: "RLC-T1-2028-0001" });
      const paid = await db().select().from(payment).where(eq(payment.enrolmentId, id));
      expect(paid.map((p) => p.academicYearId)).toEqual([YEAR, YEAR]); // the fees stay the child's own year's
    } finally {
      await withActor(ADMIN_ID, "cleanup", async (tx) => {
        await tx.execute(sql`set local session_replication_role = replica`); // a counter never goes, by trigger
        await tx.delete(numberCounter).where(eq(numberCounter.academicYearId, next!.id));
        await tx.execute(sql`set local session_replication_role = origin`);
        await tx.delete(academicYear).where(eq(academicYear.id, next!.id));
      });
    }
  });

  it("a number the format cannot print: no_numbers_left, no payment row, the counter unchanged", async () => {
    const id = await pupil("X");
    const set = (receiptNoFormat: string, receiptStart: number) =>
      withActor(ADMIN_ID, "test", async (tx) => {
        await tx.update(institution).set({ receiptNoFormat }).where(eq(institution.id, RLC));
        await tx.update(academicYear).set({ receiptStart }).where(eq(academicYear.id, YEAR));
      });
    const [was] = await db()
      .select({ f: institution.receiptNoFormat })
      .from(institution)
      .where(eq(institution.id, RLC));
    try {
      await clearNumbers(RLC);
      await set(`${"A".repeat(29)}{T}{YYYY}{N}`, 999999); // 40 characters at 999999
      expect(await pay(COLLECTOR, id, 100)).toMatchObject({ ok: true });
      const before = await db().select().from(numberCounter).where(eq(numberCounter.institutionId, RLC));
      expect(before.map((c) => c.last)).toEqual([999999]);
      expect(await pay(COLLECTOR, id, 100)).toEqual({ ok: false, code: "no_numbers_left" });
      expect(await db().select().from(payment).where(eq(payment.enrolmentId, id))).toHaveLength(1);
      expect(
        (await db().select().from(numberCounter).where(eq(numberCounter.institutionId, RLC))).map((c) => c.last),
      ).toEqual([999999]);
      await assertMoneyHeld(id);
    } finally {
      await set(was!.f, 1);
      await clearNumbers(RLC);
    }
  });

  it("Received on today in the UAE is accepted when the UTC date is still yesterday", async () => {
    const id = await pupil("Y");
    const late = new Date("2027-11-14T21:30:00Z"); // 01:30 on the 15th in Abu Dhabi
    const r = await collectPayment(
      COLLECTOR,
      collectInput.parse({ enrolmentId: id, amount: 100, mode: "cash", receivedOn: "2027-11-15" }),
      "2027-11-15",
      late,
    );
    expect(r).toMatchObject({ ok: true });
    await assertMoneyHeld(id);
  });
});
