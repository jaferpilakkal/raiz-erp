import { formatDate } from "@/lib/format";
import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aisha, frozenPlan } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import {
  discount,
  document,
  feePlan,
  feePlanLine,
  institution,
  numberCounter,
  payment,
  termEntry,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { paymentsLog } from "@/lib/db/payments";
import { studentPayments } from "@/lib/db/collection";
import { cancelInput, collectInput, refundInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { cancelReceipt, refundOverpaid } from "@/lib/workflows/collection/money";
import { gradeId, JUNIOR, RLC, YEAR } from "./forms";
import { assertMoneyHeld } from "./money";

// M14 task 5: cancelReceipt on Aisha (Grade 7 re-registration; terms 3,317 · 3,622 · ...), fictional pupils.
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m14cancel-${Date.now()}`;
const TODAY = "2027-11-15";
const NOW = new Date("2027-11-15T10:00:00+04:00");
const as = (role: Role, institutionIds: string[]): AuthUser => ({
  id: ADMIN_ID,
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
});
const COLLECTOR = as("admission_officer", [RLC]);
const SUPER = as("super_admin", []);

let trn: string | null;
const made: string[] = [];
async function pupil(label: string) {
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
      admission_date, fee_plan_id, status)
    select s.id, ${YEAR}, ${RLC}, ${JUNIOR}, ${g7}, 're_registration', '2027-04-01', ${fp!.id}, 'approved' from s returning id`);
  made.push(r!.id);
  return r!.id;
}
const pay = (enrolmentId: string, amount: number, over: Record<string, unknown> = {}) =>
  collectPayment(
    COLLECTOR,
    collectInput.parse({ enrolmentId, amount, mode: "pos", reference: "004512", receivedOn: TODAY, ...over }),
    TODAY,
    NOW,
  );
const cancel = (paymentId: string, who = SUPER, reason = "Wrong amount typed") =>
  cancelReceipt(who, cancelInput.parse({ paymentId, reason }), "2027-11-16");
const entriesOf = (id: string) => db().select().from(termEntry).where(eq(termEntry.enrolmentId, id));
const counters = async () =>
  JSON.stringify(await db().select().from(numberCounter).where(eq(numberCounter.institutionId, RLC)));
const setTrn = (t: string | null) =>
  withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn: t }).where(eq(institution.id, RLC)));
const paymentOf = async (id: string) => (await db().select().from(payment).where(eq(payment.id, id)))[0]!;

/** Term 1 paid in full, then 1,922 typed instead of 1,292: a payment of 1,922 sitting in Term 2. */
async function wrongAmount(label: string) {
  const id = await pupil(label);
  expect(await pay(id, 3317, { receivedOn: "2027-04-10" })).toMatchObject({ ok: true });
  const r = await pay(id, 1922, { receivedOn: "2027-09-05", reference: "POS-2" });
  if (!r.ok) throw new Error("payment refused");
  return { id, paymentId: r.paymentId, receiptNo: r.receiptNo };
}

beforeAll(async () => {
  [{ trn }] = await db().select({ trn: institution.trn }).from(institution).where(eq(institution.id, RLC));
  await setTrn("100000000000003");
  await db().execute(sql`delete from number_counter where institution_id = ${RLC} and academic_year_id = ${YEAR}`);
}, 60_000);

afterAll(async () => {
  if (made.length) {
    const mine = sql`(${sql.join(
      made.map((m) => sql`${m}::uuid`),
      sql`, `,
    )})`;
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`); // money rows are insert-only
      await tx.execute(
        sql`delete from document_print where document_id in (select id from document where enrolment_id in ${mine})`,
      );
      await tx.execute(sql`delete from document where enrolment_id in ${mine}`);
      await tx.execute(sql`delete from term_entry where enrolment_id in ${mine}`);
      await tx.execute(sql`delete from refund where enrolment_id in ${mine}`);
      await tx.execute(sql`delete from payment where enrolment_id in ${mine}`);
      await tx.execute(sql`create temp table gone on commit drop as
        select student_id, fee_plan_id from enrolment where id in ${mine}`);
      await tx.execute(sql`delete from enrolment where id in ${mine}`);
      await tx.execute(sql`delete from student where id in (select student_id from gone)`);
      await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select fee_plan_id from gone)`);
      await tx.execute(sql`delete from discount where fee_plan_id in (select fee_plan_id from gone)`);
      await tx.execute(sql`delete from fee_plan where id in (select fee_plan_id from gone)`);
    });
  }
  await db().execute(sql`delete from number_counter where institution_id = ${RLC} and academic_year_id = ${YEAR}`);
  await setTrn(trn);
});

describe("cancelReceipt (plan M14 decision 4)", () => {
  it("Aisha's 1,922 is cancelled: number kept, columns set once, entries negated, a credit note, Term 2 back", async () => {
    const { id, paymentId, receiptNo } = await wrongAmount("A");
    const r = await cancel(paymentId);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;

    const p = await paymentOf(paymentId);
    expect(p).toMatchObject({
      receiptNo,
      amount: 1922,
      cancelledBy: ADMIN_ID,
      cancelReason: "Wrong amount typed",
      creditNoteNo: r.creditNoteNo,
    });
    expect(p.cancelledAt).toBeInstanceOf(Date);
    expect(r.creditNoteNo).toMatch(/-0001$/);

    const mine = (await entriesOf(id)).filter((x) => x.paymentId === paymentId);
    expect(mine.filter((x) => x.kind === "payment").map((x) => [x.term, x.amount])).toEqual([[2, 1922]]);
    expect(mine.filter((x) => x.kind === "cancellation").map((x) => [x.term, x.amount])).toEqual([[2, -1922]]);
    const paid = (await entriesOf(id)).filter((x) => x.term === 2).reduce((s, x) => s + x.amount, 0);
    expect(paid).toBe(0);

    const docs = await db().select().from(document).where(eq(document.paymentId, paymentId));
    expect(docs.map((d) => d.kind).sort()).toEqual(["credit_note", "receipt"]);
    const note = docs.find((d) => d.kind === "credit_note")!;
    expect(note).toMatchObject({ id: r.creditNoteId, version: 1, reason: "cancellation", enrolmentId: id });
    expect(note.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(note.snapshot).toMatchObject({
      title: "CREDIT NOTE",
      creditNoteNo: r.creditNoteNo,
      // the receipt was issued today though its money came in earlier: the note cites the day of issue
      reverses: `Cancels receipt ${receiptNo} of ${formatDate(
        (await db().select().from(payment).where(eq(payment.id, paymentId)))[0]!.createdAt.toLocaleDateString("en-CA", {
          timeZone: "Asia/Dubai",
        }),
      )}`,
      vat: { before: "1,830.48", vat: "91.52", total: "1,922.00" },
    });
    expect(docs.find((d) => d.kind === "receipt")).toMatchObject({ version: 1, reason: "payment" });
    await assertMoneyHeld(id);
  });

  it("cancelled twice is refused (already_cancelled) and changes nothing", async () => {
    const { id, paymentId } = await wrongAmount("B");
    expect(await cancel(paymentId)).toMatchObject({ ok: true });
    const held = [await counters(), (await entriesOf(id)).length];
    expect(await cancel(paymentId)).toEqual({ ok: false, code: "already_cancelled" });
    expect([await counters(), (await entriesOf(id)).length]).toEqual(held);
    await assertMoneyHeld(id);
  });

  it("a payment whose term was since carried from is refused (term_below_zero) and changes nothing", async () => {
    const { id, paymentId } = await wrongAmount("C");
    // 1,500 of Term 2 moved on to Term 3 (as carry does), so cancelling 1,922 would take Term 2 below 0
    const carryId = crypto.randomUUID();
    await db()
      .insert(termEntry)
      .values([
        { enrolmentId: id, term: 2, amount: -1500, kind: "carry_out" as const, carryId, createdBy: ADMIN_ID },
        { enrolmentId: id, term: 3, amount: 1500, kind: "carry_in" as const, carryId, createdBy: ADMIN_ID },
      ]);
    const held = [await counters(), (await entriesOf(id)).length];
    expect(await cancel(paymentId)).toEqual({ ok: false, code: "term_below_zero" });
    expect([await counters(), (await entriesOf(id)).length]).toEqual(held);
    expect((await paymentOf(paymentId)).cancelledAt).toBeNull();
    await assertMoneyHeld(id);
  });

  it("an imported payment is cancelled by the super admin with no credit note, no number and no document; its money leaves the terms (M16 Q7 A)", async () => {
    const id = await pupil("D");
    const [p] = await db()
      .insert(payment)
      .values({
        enrolmentId: id,
        institutionId: RLC,
        academicYearId: YEAR,
        amount: 500,
        receivedOn: "2027-04-01",
        mode: "cash",
        receiptNo: `${TAG}-OLD-1`,
        imported: true,
        createdBy: ADMIN_ID,
        createdAt: NOW,
      })
      .returning();
    await db()
      .insert(termEntry)
      .values({ enrolmentId: id, term: 1, amount: 500, kind: "payment", paymentId: p!.id, createdBy: ADMIN_ID });
    // an officer (no receipt.cancel) is refused and nothing changes
    const held = await counters();
    expect(await cancel(p!.id, COLLECTOR)).toEqual({ ok: false, code: "out_of_scope" });
    expect((await paymentOf(p!.id)).cancelledAt).toBeNull();

    expect(await cancel(p!.id)).toEqual({ ok: true, creditNoteNo: null, creditNoteId: null });
    expect(await counters()).toBe(held); // no number taken
    expect(await paymentOf(p!.id)).toMatchObject({
      imported: true,
      cancelledBy: ADMIN_ID,
      cancelReason: "Wrong amount typed",
      creditNoteNo: null,
    });
    expect((await paymentOf(p!.id)).cancelledAt).toBeInstanceOf(Date);
    expect(await db().select().from(document).where(eq(document.paymentId, p!.id))).toHaveLength(0);
    expect((await entriesOf(id)).filter((x) => x.term === 1).reduce((t, x) => t + x.amount, 0)).toBe(0);
    expect((await entriesOf(id)).filter((x) => x.kind === "cancellation").map((x) => [x.term, x.amount])).toEqual([
      [1, -500],
    ]);
    expect(await cancel(p!.id)).toEqual({ ok: false, code: "already_cancelled" });
    // F2 and F6 list it as cancelled, with no credit note
    const [f2] = (await studentPayments(id)).filter((x) => x.id === p!.id);
    expect(f2).toMatchObject({ imported: true, documentId: null, cancelled: { creditNoteNo: "", creditNoteId: null } });
    const { rows } = await paymentsLog(SUPER, { from: "2026-01-01", to: "2099-12-31" });
    expect(rows.find((r) => r.key === `p-${p!.id}`)).toMatchObject({ cancelled: true, amount: null });
    expect(rows.find((r) => r.key === `c-${p!.id}`)).toMatchObject({
      kind: "cancellation",
      no: `${TAG}-OLD-1`,
      note: "Cancelled · carried over from the sheet · Wrong amount typed",
    });
    await assertMoneyHeld(id);
  });

  it("an imported payment cancelled with no TRN set still works (no tax document is made)", async () => {
    const id = await pupil("N1");
    const [p] = await db()
      .insert(payment)
      .values({
        enrolmentId: id,
        institutionId: RLC,
        academicYearId: YEAR,
        amount: 300,
        receivedOn: "2027-04-01",
        mode: "cash",
        receiptNo: `${TAG}-OLD-2`,
        imported: true,
        createdBy: ADMIN_ID,
        createdAt: NOW,
      })
      .returning();
    await db()
      .insert(termEntry)
      .values({ enrolmentId: id, term: 1, amount: 300, kind: "payment", paymentId: p!.id, createdBy: ADMIN_ID });
    await setTrn(null);
    try {
      expect(await cancel(p!.id)).toMatchObject({ ok: true, creditNoteNo: null });
    } finally {
      await setTrn("100000000000003");
    }
    await assertMoneyHeld(id);
  });

  it("refuses with no TRN (no_trn) before any number is taken", async () => {
    const { id, paymentId } = await wrongAmount("E");
    const held = await counters();
    await setTrn(null);
    try {
      expect(await cancel(paymentId)).toEqual({ ok: false, code: "no_trn" });
    } finally {
      await setTrn("100000000000003");
    }
    expect(await counters()).toBe(held);
    expect((await paymentOf(paymentId)).cancelledAt).toBeNull();
    await assertMoneyHeld(id);
  });

  it("refuses the officer, the accountant (who refunds, never cancels) and an unknown payment (out_of_scope)", async () => {
    const { id, paymentId } = await wrongAmount("F");
    expect(await cancel(paymentId, COLLECTOR)).toEqual({ ok: false, code: "out_of_scope" });
    expect(await cancel(paymentId, as("accountant", [RLC]))).toEqual({ ok: false, code: "out_of_scope" });
    expect(await cancel(crypto.randomUUID())).toEqual({ ok: false, code: "out_of_scope" });
    expect((await paymentOf(paymentId)).cancelledAt).toBeNull();
    await assertMoneyHeld(id);
  });

  it("a receipt's credit note and a refund's credit note share one gap-free series", async () => {
    const a = await wrongAmount("G");
    const first = await cancel(a.paymentId);
    // 200 more landed in Term 1 than it owes (written straight, as an overpaid term), then refunded
    const [extra] = await db()
      .insert(payment)
      .values({
        enrolmentId: a.id,
        institutionId: RLC,
        academicYearId: YEAR,
        amount: 200,
        receivedOn: "2027-04-12",
        mode: "cash",
        receiptNo: `${TAG}-X-1`,
        beforeVatFils: 19048,
        vatFils: 952,
        createdBy: ADMIN_ID,
        createdAt: NOW,
      })
      .returning();
    await db()
      .insert(termEntry)
      .values({ enrolmentId: a.id, term: 1, amount: 200, kind: "payment", paymentId: extra!.id, createdBy: ADMIN_ID });
    const refunded = await refundOverpaid(
      SUPER,
      refundInput("2027-12-31").parse({
        enrolmentId: a.id,
        term: 1,
        amount: 200,
        refundedOn: "2027-11-16",
        mode: "cash",
        reason: "Paid twice",
      }),
      "2027-11-16",
    );
    const b = await wrongAmount("H");
    const second = await cancel(b.paymentId);
    if (!first.ok || !refunded.ok || !second.ok || !first.creditNoteNo || !second.creditNoteNo)
      throw new Error("a step was refused");
    const n = (s: string) => Number(s.slice(-4));
    expect([n(first.creditNoteNo), n(refunded.creditNoteNo), n(second.creditNoteNo)]).toEqual([
      n(first.creditNoteNo),
      n(first.creditNoteNo) + 1,
      n(first.creditNoteNo) + 2,
    ]);
    await assertMoneyHeld(a.id);
    await assertMoneyHeld(b.id);
  });
});
