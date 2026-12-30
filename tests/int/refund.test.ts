import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { daniel, frozenPlan, ten } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { studentFees } from "@/lib/db/collection";
import { pendingRefundRequests, refundRequests, termRequests } from "@/lib/db/refund-requests";
import {
  document,
  enrolment,
  feePlan,
  feePlanLine,
  institution,
  numberCounter,
  refund,
  refundRequest,
  termEntry,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import {
  approveRequestInput,
  carryInput,
  collectInput,
  declineRequestInput,
  refundInput,
  refundRequestInput,
} from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { importPayments } from "@/lib/workflows/collection/import";
import {
  approveRefundRequest,
  carryOverpaid,
  declineRefundRequest,
  refundOverpaid,
  requestRefund,
} from "@/lib/workflows/collection/money";
import { areaId, BUDS, gradeId, RLC, RZG, YEAR_RZG } from "./forms";
import { assertMoneyHeld, busMonths, clearNumbers } from "./money";

// M14 task 4: refundOverpaid on Daniel (KG-1 new, Al Wathba; Al Wathba terms 3,840 · 3,920 · 2,940).
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m14refund-${Date.now()}`;
const TODAY = "2027-11-15";
const NOW = new Date("2027-11-15T10:00:00+04:00");
const as = (role: Role, institutionIds: string[]): AuthUser => ({
  id: ADMIN_ID,
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
});
const COLLECTOR = as("admission_officer", [RZG]);
const SUPER = as("super_admin", []);
const ACCOUNTANT = as("accountant", [RZG]);

const made: string[] = [];
const trn = new Map<string, string | null>();

async function daniel1(label: string) {
  const grade = await gradeId("KG-1");
  const plan = computeFeePlan(daniel);
  const [fp] = await db()
    .insert(feePlan)
    .values({
      institutionId: RZG,
      academicYearId: YEAR_RZG,
      gradeId: grade,
      admissionType: "new",
      ...frozenPlan(),
    })
    .returning();
  const home = await areaId("Al Wathba", RZG);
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
    with f as (insert into family default values returning id),
    s as (insert into student (family_id, admission_no, full_name, dob, gender, status)
      values ((select id from f), ${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2022-01-01', 'boy', 'active') returning id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status)
    select s.id, ${YEAR_RZG}, ${RZG}, ${BUDS}, ${grade}, 'new'::admission_type, '2027-04-01', ${fp!.id},
      'approved'::enrolment_status from s returning id`);
  made.push(r!.id);
  return r!.id;
}

const pay = (enrolmentId: string, amount: number, receivedOn: string, who = COLLECTOR) =>
  collectPayment(
    who,
    collectInput.parse({ enrolmentId, amount, mode: "pos", reference: "POS-1", receivedOn }),
    TODAY,
    NOW,
  );
const refundIn = (enrolmentId: string, over: Partial<Record<string, unknown>> = {}) =>
  refundInput("2027-12-31").parse({
    enrolmentId,
    term: 2,
    amount: 760,
    refundedOn: "2027-11-16",
    mode: "account_transfer",
    reference: "TRF 90417",
    reason: "Away in November",
    ...over,
  });
const doRefund = (
  enrolmentId: string,
  over: Partial<Record<string, unknown>> = {},
  who = SUPER,
  today = "2027-11-16",
) => refundOverpaid(who, refundIn(enrolmentId, over), today);
const fees = async (id: string) => (await studentFees(SUPER, id, TODAY))!;
const entriesOf = (id: string) => db().select().from(termEntry).where(eq(termEntry.enrolmentId, id));

/** Daniel paid 3,840 and 3,920, then Nov + Dec transport unticked: Term 2 owes 3,160 and is overpaid 760. */
async function overpaidDaniel(label: string) {
  const id = await daniel1(label);
  expect(await pay(id, 3840, "2027-04-10")).toMatchObject({ ok: true });
  expect(await pay(id, 3920, "2027-09-05")).toMatchObject({ ok: true });
  expect(await busMonths(COLLECTOR.id, id, ten(1023 & ~(3 << 5)), "away in November")).toMatchObject({ ok: true });
  expect((await fees(id)).terms.map((x) => x.overpaid)).toEqual([0, 760, 0]);
  return id;
}

beforeAll(async () => {
  trn.set(RZG, (await db().select({ t: institution.trn }).from(institution).where(eq(institution.id, RZG)))[0]!.t);
  await withActor(ADMIN_ID, "test", (tx) =>
    tx.update(institution).set({ trn: "100000000000003" }).where(eq(institution.id, RZG)),
  );
}, 60_000);

afterAll(async () => {
  for (const [id, t] of trn)
    await withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn: t }).where(eq(institution.id, id)));
  if (!made.length) return;
  // insert-only money rows go with the triggers off, as in the M12 tests
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    const ids = sql.join(
      made.map((m) => sql`${m}::uuid`),
      sql`, `,
    );
    const list = async (col: string) =>
      sql`(${sql.join(
        (
          await tx.execute<{ id: string }>(
            sql.raw(`select ${col} as id from enrolment where id in (${made.map((m) => `'${m}'`).join(",")})`),
          )
        ).map((r) => sql`${r.id}::uuid`),
        sql`, `,
      )})`;
    const plans = await list("fee_plan_id");
    const students = await list("student_id");
    await tx.execute(sql`delete from term_entry where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from document where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from refund_request where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from refund where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from payment where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_change_note where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in ${plans}`);
    await tx.execute(sql`delete from discount where fee_plan_id in ${plans}`);
    await tx.delete(enrolment).where(inArray(enrolment.id, made));
    await tx.execute(sql`delete from fee_plan where id in ${plans}`);
    await tx.execute(sql`delete from student where id in ${students}`);
  });
  await clearNumbers(RZG);
});

describe("refundOverpaid (plan M14 decision 3)", () => {
  it("Daniel's overpaid 760 is refunded: credit note RZG-CN-2027-0001, VAT in fils, a refund entry, both documents", async () => {
    const id = await overpaidDaniel("R1");
    const r = await doRefund(id);
    expect(r).toMatchObject({ ok: true, creditNoteNo: "RZG-CN-2027-0001" });

    const [row] = await db().select().from(refund).where(eq(refund.enrolmentId, id));
    expect(row).toMatchObject({
      term: 2,
      amount: 760,
      refundedOn: "2027-11-16",
      mode: "account_transfer",
      reference: "TRF 90417",
      reason: "Away in November",
      creditNoteNo: "RZG-CN-2027-0001",
      beforeVatFils: 72381,
      vatFils: 3619,
      createdBy: ADMIN_ID,
    });
    const moved = (await entriesOf(id)).filter((x) => x.kind === "refund");
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({ term: 2, amount: -760, refundId: row!.id, paymentId: null });
    expect((await fees(id)).terms[1]).toMatchObject({ total: 3160, paid: 3160, state: "Paid", overpaid: 0 });

    const docs = await db().select().from(document).where(eq(document.refundId, row!.id));
    expect(docs.map((d) => d.kind).sort()).toEqual(["credit_note", "refund_letter"]);
    for (const d of docs) {
      expect(d).toMatchObject({ version: 1, reason: "refund", enrolmentId: id, paymentId: null });
      expect(d.contentHash).toMatch(/^[0-9a-f]{64}$/);
    }
    const letter = docs.find((d) => d.kind === "refund_letter")!;
    expect(letter.snapshot).toMatchObject({ title: "REFUND LETTER", creditNoteNo: "RZG-CN-2027-0001" });
    expect(docs.find((d) => d.kind === "credit_note")!.snapshot).toMatchObject({
      title: "CREDIT NOTE",
      reverses: "Refund of Term 2 overpaid",
    });
    await assertMoneyHeld(id);
  });

  it("a term overpaid by imported money is refunded like any other (M16 Q6 A): refund, letter, credit note of our series", async () => {
    const id = await daniel1("R0");
    const adm = `${TAG.toUpperCase()}-R0`;
    const imp = await importPayments(
      [
        {
          line: 2,
          admissionNo: adm,
          receiptNo: `${TAG}-S1`,
          receivedOn: "2027-04-10",
          amount: "3840",
          mode: "pos",
          reference: "",
          note: "",
        },
        {
          line: 3,
          admissionNo: adm,
          receiptNo: `${TAG}-S2`,
          receivedOn: "2027-09-05",
          amount: "3920",
          mode: "pos",
          reference: "",
          note: "",
        },
      ],
      ADMIN_ID,
      { year: "2027-2028", apply: true, today: TODAY, now: NOW },
    );
    expect(imp).toMatchObject({ ok: true, applied: true });
    expect(await busMonths(COLLECTOR.id, id, ten(1023 & ~(3 << 5)), "away in November")).toMatchObject({ ok: true });
    expect((await fees(id)).terms.map((x) => x.overpaid)).toEqual([0, 760, 0]);

    const r = await doRefund(id);
    expect(r).toMatchObject({ ok: true, creditNoteNo: expect.stringMatching(/^RZG-CN-2027-\d{4}$/) });
    const [row] = await db().select().from(refund).where(eq(refund.enrolmentId, id));
    expect(row).toMatchObject({ term: 2, amount: 760, beforeVatFils: 72381, vatFils: 3619 });
    const docs = await db().select().from(document).where(eq(document.refundId, row!.id));
    expect(docs.map((d) => d.kind).sort()).toEqual(["credit_note", "refund_letter"]);
    expect((await fees(id)).terms[1]).toMatchObject({ paid: 3160, overpaid: 0 });
    await assertMoneyHeld(id);
  });

  it("refuses more than the overpaid (over_overpaid) and a term not overpaid (not_overpaid), writing nothing", async () => {
    const id = await overpaidDaniel("R2");
    const before = (await entriesOf(id)).length;
    expect(await doRefund(id, { amount: 761 })).toEqual({ ok: false, code: "over_overpaid" });
    expect(await doRefund(id, { term: 1, amount: 1 })).toEqual({ ok: false, code: "not_overpaid" });
    expect(await doRefund(id, { term: 3, amount: 1 })).toEqual({ ok: false, code: "not_overpaid" });
    expect(await doRefund(id, { refundedOn: "2027-11-16" }, SUPER, "2027-11-15")).toEqual({
      ok: false,
      code: "invalid",
    });
    expect((await entriesOf(id)).length).toBe(before);
    expect(await db().select().from(refund).where(eq(refund.enrolmentId, id))).toHaveLength(0);
    // a part refund leaves the rest refundable
    expect(await doRefund(id, { amount: 100 })).toMatchObject({ ok: true });
    expect((await fees(id)).terms[1]).toMatchObject({ overpaid: 660 });
    expect(await doRefund(id, { amount: 661 })).toEqual({ ok: false, code: "over_overpaid" });
    await assertMoneyHeld(id);
  });

  it("refuses with no TRN (no_trn) before any number is taken, and the officer (out_of_scope)", async () => {
    const id = await overpaidDaniel("R3");
    const counters = async () =>
      JSON.stringify(await db().select().from(numberCounter).where(eq(numberCounter.institutionId, RZG)));
    const held = await counters();
    expect(await doRefund(id, {}, COLLECTOR)).toEqual({ ok: false, code: "out_of_scope" });
    await withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn: null }).where(eq(institution.id, RZG)));
    try {
      expect(await doRefund(id)).toEqual({ ok: false, code: "no_trn" });
    } finally {
      await withActor(ADMIN_ID, "test", (tx) =>
        tx.update(institution).set({ trn: "100000000000003" }).where(eq(institution.id, RZG)),
      );
    }
    expect(await counters()).toBe(held);
    expect(await db().select().from(refund).where(eq(refund.enrolmentId, id))).toHaveLength(0);
    await assertMoneyHeld(id);
  });

  it("two refunds of the whole 760 at once: one pays back, the other finds nothing overpaid", async () => {
    const id = await overpaidDaniel("R6");
    const rs = await Promise.all([doRefund(id), doRefund(id)]);
    expect(rs.map((r) => (r.ok ? "ok" : r.code)).sort()).toEqual(["not_overpaid", "ok"]);
    expect((await fees(id)).terms[1]).toMatchObject({ paid: 3160, overpaid: 0 });
    await assertMoneyHeld(id);
  });

  it("two refunds take consecutive credit-note numbers", async () => {
    const a = await overpaidDaniel("R4");
    const b = await overpaidDaniel("R5");
    const one = await doRefund(a, { amount: 10 });
    const two = await doRefund(b, { amount: 20 });
    if (!one.ok || !two.ok) throw new Error("refunds refused");
    const n = (s: string) => Number(s.slice(-4));
    expect(n(two.creditNoteNo)).toBe(n(one.creditNoteNo) + 1);
    await assertMoneyHeld(a);
    await assertMoneyHeld(b);
  });
});

// The owner's changes of 8 Dec 2026 (plan changes-8dec, tasks 8 and 10): the accountant refunds; the officer asks,
// and whoever may refund approves or declines.
const counters = async () =>
  JSON.stringify(await db().select().from(numberCounter).where(eq(numberCounter.institutionId, RZG)));
const ask = (enrolmentId: string, over: Partial<Record<string, unknown>> = {}, who = COLLECTOR) =>
  requestRefund(
    who,
    refundRequestInput.parse({ enrolmentId, term: 2, amount: 760, reason: "Away in November", ...over }),
  );
const approve = (requestId: string, who = ACCOUNTANT, today = "2027-11-16") =>
  approveRefundRequest(
    who,
    approveRequestInput("2027-12-31").parse({
      requestId,
      refundedOn: "2027-11-16",
      mode: "account_transfer",
      reference: "TRF 90417",
    }),
    today,
  );
const decline = (requestId: string, who = ACCOUNTANT) =>
  declineRefundRequest(who, declineRequestInput.parse({ requestId, reason: "Carry it to Term 3 instead" }));
const requestsOf = (id: string) =>
  db().select().from(refundRequest).where(eq(refundRequest.enrolmentId, id)).orderBy(refundRequest.requestedAt);
/** Asks as the officer and gives the request's id. */
async function asked(id: string, over: Partial<Record<string, unknown>> = {}) {
  const r = await ask(id, over);
  if (!r.ok) throw new Error(`request refused: ${r.code}`);
  return r.requestId;
}

describe("the accountant refunds (the owner, 8 Dec 2026)", () => {
  it("in their own institution, not from another one", async () => {
    const id = await overpaidDaniel("A1");
    expect(await doRefund(id, {}, as("accountant", [RLC]))).toEqual({ ok: false, code: "out_of_scope" });
    expect(await db().select().from(refund).where(eq(refund.enrolmentId, id))).toHaveLength(0);
    expect(await doRefund(id, {}, ACCOUNTANT)).toMatchObject({
      ok: true,
      creditNoteNo: expect.stringMatching(/^RZG-CN-2027-\d{4}$/),
    });
    expect((await fees(id)).terms[1]).toMatchObject({ paid: 3160, overpaid: 0 });
    await assertMoneyHeld(id);
  });
});

describe("refund requests: requestRefund, approveRefundRequest, declineRefundRequest", () => {
  it("an officer asks and an accountant approves: the refund, its documents, the request approved and linked", async () => {
    const id = await overpaidDaniel("Q1");
    const requestId = await asked(id);
    // nothing has moved; the request is the approvers' to see, never the officer's or another institution's
    expect((await fees(id)).terms[1]).toMatchObject({ overpaid: 760 });
    expect(await db().select().from(refund).where(eq(refund.enrolmentId, id))).toHaveLength(0);
    expect((await refundRequests(ACCOUNTANT))!.filter((r) => r.enrolmentId === id)).toMatchObject([
      { id: requestId, status: "pending", term: 2, amount: 760, studentName: `${TAG} Q1`, creditNoteNo: null },
    ]);
    expect(await pendingRefundRequests(ACCOUNTANT)).toBeGreaterThanOrEqual(1);
    expect(await refundRequests(COLLECTOR)).toBeNull();
    expect(await pendingRefundRequests(COLLECTOR)).toBe(0);
    expect((await refundRequests(as("accountant", [RLC])))!.filter((r) => r.enrolmentId === id)).toEqual([]);
    expect(await termRequests(id)).toEqual(
      new Map([[2, { term: 2, status: "pending", amount: 760, declineReason: null }]]),
    );
    // one waiting request per term; a term that is not overpaid has nothing to ask for
    expect(await ask(id, { amount: 100 })).toEqual({ ok: false, code: "already_requested" });
    expect(await ask(id, { term: 1, amount: 1 })).toEqual({ ok: false, code: "not_overpaid" });

    const r = await approve(requestId);
    expect(r).toMatchObject({ ok: true, creditNoteNo: expect.stringMatching(/^RZG-CN-2027-\d{4}$/) });
    const [row] = await db().select().from(refund).where(eq(refund.enrolmentId, id));
    expect(row).toMatchObject({
      term: 2,
      amount: 760,
      reason: "Away in November",
      refundedOn: "2027-11-16",
      mode: "account_transfer",
      reference: "TRF 90417",
      beforeVatFils: 72381,
      vatFils: 3619,
    });
    const docs = await db().select().from(document).where(eq(document.refundId, row!.id));
    expect(docs.map((d) => d.kind).sort()).toEqual(["credit_note", "refund_letter"]);
    const [rq] = await requestsOf(id);
    expect(rq).toMatchObject({
      status: "approved",
      refundId: row!.id,
      institutionId: RZG,
      requestedBy: ADMIN_ID,
      decidedBy: ADMIN_ID,
      declineReason: null,
    });
    expect(rq!.decidedAt).toBeInstanceOf(Date);
    expect((await fees(id)).terms[1]).toMatchObject({ paid: 3160, overpaid: 0 });
    expect((await refundRequests(ACCOUNTANT))!.find((x) => x.id === requestId)).toMatchObject({
      status: "approved",
      creditNoteNo: row!.creditNoteNo,
    });
    expect((await termRequests(id)).size).toBe(0); // an approved request shows as its refund
    // decided once
    expect(await approve(requestId)).toEqual({ ok: false, code: "already_decided" });
    expect(await decline(requestId)).toEqual({ ok: false, code: "already_decided" });
    expect(await db().select().from(refund).where(eq(refund.enrolmentId, id))).toHaveLength(1);
    await assertMoneyHeld(id);
  });

  it("two approvals at once make one refund", async () => {
    const id = await overpaidDaniel("Q5");
    const requestId = await asked(id);
    const both = await Promise.all([approve(requestId), approve(requestId, SUPER)]);
    expect(both.map((r) => (r.ok ? "ok" : r.code)).sort()).toEqual(["already_decided", "ok"]);
    expect(await db().select().from(refund).where(eq(refund.enrolmentId, id))).toHaveLength(1);
    await assertMoneyHeld(id);
  });

  it("refuses a request above the overpaid, from the accountant, and from another institution's officer", async () => {
    const id = await overpaidDaniel("Q2");
    expect(await ask(id, { amount: 761 })).toEqual({ ok: false, code: "over_overpaid" });
    expect(await ask(id, {}, ACCOUNTANT)).toEqual({ ok: false, code: "out_of_scope" }); // refunds, never asks
    expect(await ask(id, {}, as("admission_officer", [RLC]))).toEqual({ ok: false, code: "out_of_scope" });
    expect(await requestsOf(id)).toHaveLength(0);
  });

  const carry = (enrolmentId: string) =>
    carryOverpaid(COLLECTOR, carryInput.parse({ enrolmentId, term: 2, amount: 760 }));

  it("a pending request blocks the whole carry until declined, and a carry leaves nothing to request", async () => {
    const id = await overpaidDaniel("Q6");
    const requestId = await asked(id, { amount: 100 });
    expect(await carry(id)).toEqual({ ok: false, code: "refund_pending" });
    expect((await fees(id)).terms[1].overpaid).toBe(760);
    expect(await decline(requestId)).toEqual({ ok: true });
    expect(await carry(id)).toMatchObject({ ok: true, amount: 760 });
    expect(await ask(id)).toEqual({ ok: false, code: "not_overpaid" });
    await assertMoneyHeld(id);
  });

  it("a simultaneous request and carry have exactly one winner", async () => {
    const id = await overpaidDaniel("Q7");
    const [request, move] = await Promise.all([ask(id), carry(id)]);
    expect([request.ok, move.ok]).toEqual(request.ok ? [true, false] : [false, true]);
    expect(request.ok ? move : request).toMatchObject({ code: request.ok ? "refund_pending" : "not_overpaid" });
    await assertMoneyHeld(id);
  });

  it("approval rechecks the balance even if a refund was recorded directly, and takes no second number", async () => {
    const id = await overpaidDaniel("Q3");
    const requestId = await asked(id);
    expect(await doRefund(id)).toMatchObject({ ok: true });
    const held = await counters();
    expect(await approve(requestId)).toEqual({ ok: false, code: "not_overpaid" });
    expect(await counters()).toBe(held);
    expect((await requestsOf(id))[0]).toMatchObject({ status: "pending", refundId: null, decidedBy: null });
    expect(await decline(requestId)).toEqual({ ok: true });
    expect((await requestsOf(id))[0]).toMatchObject({
      status: "declined",
      declineReason: "Carry it to Term 3 instead",
      refundId: null,
      decidedBy: ADMIN_ID,
    });
    expect(await db().select().from(refund).where(eq(refund.enrolmentId, id))).toHaveLength(1);
    // F2 still reads it, though the term is no longer overpaid; it leaves after 30 days, as on the requests page
    expect((await termRequests(id)).get(2)).toMatchObject({ status: "declined" });
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`); // a decision never changes (trigger)
      await tx
        .update(refundRequest)
        .set({ decidedAt: new Date(Date.now() - 31 * 86_400_000) })
        .where(eq(refundRequest.enrolmentId, id));
    });
    expect((await termRequests(id)).size).toBe(0);
    await assertMoneyHeld(id);
  });

  it("another institution's approver and the officer decide nothing; after a decline the officer may ask again", async () => {
    const id = await overpaidDaniel("Q4");
    const requestId = await asked(id);
    for (const who of [as("accountant", [RLC]), as("institution_admin", [RLC]), COLLECTOR]) {
      expect(await approve(requestId, who)).toEqual({ ok: false, code: "out_of_scope" });
      expect(await decline(requestId, who)).toEqual({ ok: false, code: "out_of_scope" });
    }
    expect(await approve("00000000-0000-4000-8000-000000000000")).toEqual({ ok: false, code: "out_of_scope" });
    expect((await requestsOf(id))[0]).toMatchObject({ status: "pending" });

    expect(await decline(requestId, as("institution_admin", [RZG]))).toEqual({ ok: true });
    expect(await termRequests(id)).toEqual(
      new Map([[2, { term: 2, status: "declined", amount: 760, declineReason: "Carry it to Term 3 instead" }]]),
    );
    const again = await asked(id, { amount: 500 });
    expect((await requestsOf(id)).map((r) => r.status)).toEqual(["declined", "pending"]);
    expect((await termRequests(id)).get(2)).toMatchObject({ status: "pending", amount: 500 });
    // a part of the overpaid approved by the super admin leaves the rest overpaid
    expect(await approve(again, SUPER)).toMatchObject({ ok: true });
    expect((await fees(id)).terms[1]).toMatchObject({ overpaid: 260 });
    await assertMoneyHeld(id);
  });
});
