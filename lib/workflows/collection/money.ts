// Money moved after it was paid (plan M14 decisions 2-5): carry, refund and cancel; and a refund asked for by the
// officer, then approved or declined (the owner, 8 Dec 2026).
// Insert-only rows in one transaction (ADR-026); every action locks the enrolment, then the fee plan, the order
// `collectPayment` and the F2 saves take, so all money actions for one student queue.
import { and, eq, sql, type SQL } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { collectionScope } from "@/lib/db/collection";
import type { Tx } from "@/lib/db/client";
import { cancelFacts, refundFacts } from "@/lib/db/documents";
import { loadPlan } from "@/lib/db/fee-plan";
import { document, enrolment, feePlan, institution, payment, refund, refundRequest, termEntry } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import {
  buildCreditNoteSnapshot,
  buildRefundSnapshot,
  CREDIT_NOTE_TEMPLATE,
  REFUND_LETTER_TEMPLATE,
} from "@/lib/documents/refund";
import { contentHash } from "@/lib/documents/letter";
import { vatSplit } from "@/lib/fees/terms";
import { postCancel, postRefund } from "@/lib/workflows/books/fees";
import { NoNumbersLeft, takeNumber } from "./numbers";
import type {
  ApproveRequestInput,
  CancelInput,
  CarryInput,
  DeclineRequestInput,
  RefundInput,
  RefundRequestInput,
} from "@/lib/validators/collection";

export type CarryCode =
  "out_of_scope" | "no_next_term" | "refund_pending" | "not_overpaid" | "cheque_waiting" | "changed";
export type CarryResult = { ok: true; carryId: string; amount: number } | { ok: false; code: CarryCode };
const refuse = (code: CarryCode): CarryResult => ({ ok: false, code });

type Locked = {
  id: string;
  institutionId: string;
  academicYearId: string;
  gradeId: string;
  feePlanId: string;
};

/** Locks the enrolment row (so money actions for one student queue); null when it is out of the actor's scope. */
async function lockEnrolment(tx: Tx, scope: SQL, enrolmentId: string): Promise<Locked | null> {
  const [e] = await tx
    .select({
      id: enrolment.id,
      institutionId: enrolment.institutionId,
      academicYearId: enrolment.academicYearId,
      gradeId: enrolment.gradeId,
      feePlanId: enrolment.feePlanId,
    })
    .from(enrolment)
    .where(and(scope, eq(enrolment.id, enrolmentId)))
    .for("update");
  return e ?? null;
}

/**
 * Locks the fee plan next (so a fee save or a payment in flight has committed), then reads what the term is
 * worth and what it holds; the overpaid part is `max(paid - total, 0)`. An unfrozen plan has nothing overpaid.
 */
async function overpaidOf(tx: Tx, e: Locked, term: number): Promise<number> {
  const [fp] = await tx
    .select({ frozenAt: feePlan.frozenAt })
    .from(feePlan)
    .where(eq(feePlan.id, e.feePlanId))
    .for("update");
  if (!fp?.frozenAt) return 0;
  const { rows, input: feeIn } = await loadPlan(
    tx,
    {
      feePlanId: e.feePlanId,
      institutionId: e.institutionId,
      academicYearId: e.academicYearId,
      gradeId: e.gradeId,
      admissionType: "new",
      transportOptIn: false,
      areaId: "",
    },
    { structure: false },
  );
  // as studentFees: a plan with no tuition has nothing owed
  const totals = feeIn && rows.some((r) => r.kind === "tuition") ? computeFeePlan(feeIn).terms : [0, 0, 0];
  const [paidRow] = await tx
    .select({ sum: sql<number>`coalesce(sum(${termEntry.amount}), 0)::int` })
    .from(termEntry)
    .where(and(eq(termEntry.enrolmentId, e.id), eq(termEntry.term, term)));
  return Math.max((paidRow?.sum ?? 0) - (totals[term - 1] ?? 0), 0);
}

/**
 * What cheques that have not cleared put into the term (M17 decision 7): carried or refunded, it would be gone if the
 * cheque bounced. A cheque has cleared once its item in Cheques waiting is settled.
 */
async function unclearedIn(tx: Tx, enrolmentId: string, term: number): Promise<number> {
  const [r] = await tx.execute<{ sum: number }>(sql`
    select coalesce(sum(t.amount), 0)::int as sum
    from term_entry t join payment p on p.id = t.payment_id and p.mode = 'cheque'
    where t.enrolment_id = ${enrolmentId} and t.term = ${term} and exists (
      select 1 from book_item i join book_line l on l.item_id = i.id
      where i.payment_id = p.id group by i.id having sum(l.amount_fils) <> 0)`);
  return r.sum;
}

/** Called with the enrolment locked, so a request and a carry cannot both pass this check. */
async function hasPendingRequest(tx: Tx, enrolmentId: string, term: number) {
  const [pending] = await tx
    .select({ id: refundRequest.id })
    .from(refundRequest)
    .where(
      and(
        eq(refundRequest.enrolmentId, enrolmentId),
        eq(refundRequest.term, term),
        eq(refundRequest.status, "pending"),
      ),
    );
  return !!pending;
}

/**
 * Moves the whole overpaid amount of a term to the next one: `carry_out` −x on the term, `carry_in` +x on the next,
 * one `carry_id`. No payment, no number, no VAT, no document (decision 2).
 */
export async function carryOverpaid(actor: AuthUser, input: CarryInput): Promise<CarryResult> {
  const scope = collectionScope(actor);
  if (!scope) return refuse("out_of_scope");
  return withActor(actor.id, "carry", async (tx) => {
    const e = await lockEnrolment(tx, scope, input.enrolmentId);
    if (!e || !authorize(actor, "fee.carry", { institutionId: e.institutionId }).ok) return refuse("out_of_scope");
    const term = input.term as number;
    if (term >= 3) return refuse("no_next_term");

    const overpaid = await overpaidOf(tx, e, term);
    if (overpaid <= 0) return refuse("not_overpaid");
    // nothing moves money back (Q5 A), so only the figure the user was asked about is moved
    if (overpaid !== input.amount) return refuse("changed");
    if (await unclearedIn(tx, e.id, term)) return refuse("cheque_waiting");

    if (await hasPendingRequest(tx, e.id, term)) return refuse("refund_pending");
    const carryId = crypto.randomUUID();
    await tx.insert(termEntry).values([
      { enrolmentId: e.id, term, amount: -overpaid, kind: "carry_out" as const, carryId, createdBy: actor.id },
      { enrolmentId: e.id, term: term + 1, amount: overpaid, kind: "carry_in" as const, carryId, createdBy: actor.id },
    ]);
    return { ok: true, carryId, amount: overpaid };
  });
}

export type RefundCode =
  "out_of_scope" | "invalid" | "not_overpaid" | "over_overpaid" | "cheque_waiting" | "no_trn" | "no_numbers_left";
export type RefundResult =
  | { ok: true; refundId: string; creditNoteNo: string; letterId: string; creditNoteId: string }
  | { ok: false; code: RefundCode };
const refuseRefund = (code: RefundCode): RefundResult => ({ ok: false, code });

/**
 * Pays back part or all of a term's overpaid money (plan M14 decision 3): the refund row, a `refund` entry −x, a
 * credit-note number from the gap-free series, the VAT split in fils, the refund letter and the credit note.
 * Every refusal comes before the number is taken; a failure afterwards rolls the number back with the rest.
 */
export async function refundOverpaid(actor: AuthUser, input: RefundInput, today: string): Promise<RefundResult> {
  const scope = collectionScope(actor);
  if (!scope) return refuseRefund("out_of_scope");
  try {
    return await withActor(actor.id, "refund", async (tx) => {
      const e = await lockEnrolment(tx, scope, input.enrolmentId);
      if (!e || !authorize(actor, "fee.refund", { institutionId: e.institutionId }).ok)
        return refuseRefund("out_of_scope");
      return refundIn(tx, actor, e, input, today);
    });
  } catch (err) {
    if (err instanceof NoNumbersLeft) return refuseRefund("no_numbers_left"); // the transaction rolled back
    throw err;
  }
}

/** The refund itself, in the caller's transaction with the enrolment locked and the actor's `fee.refund` checked. */
async function refundIn(tx: Tx, actor: AuthUser, e: Locked, input: RefundInput, today: string): Promise<RefundResult> {
  if (input.refundedOn > today || !Number.isInteger(input.amount) || input.amount < 1) return refuseRefund("invalid");
  const [inst] = await tx.select({ trn: institution.trn }).from(institution).where(eq(institution.id, e.institutionId));
  if (!inst?.trn?.trim()) return refuseRefund("no_trn"); // a credit note is a tax document

  const overpaid = await overpaidOf(tx, e, input.term);
  if (overpaid <= 0) return refuseRefund("not_overpaid");
  if (input.amount > overpaid) return refuseRefund("over_overpaid");
  if (input.amount > overpaid - (await unclearedIn(tx, e.id, input.term))) return refuseRefund("cheque_waiting");

  const creditNoteNo = await takeNumber(tx, {
    institutionId: e.institutionId,
    kind: "credit_note",
    on: today,
  });
  const [r] = await tx
    .insert(refund)
    .values({
      enrolmentId: e.id,
      institutionId: e.institutionId,
      academicYearId: e.academicYearId,
      term: input.term,
      amount: input.amount,
      refundedOn: input.refundedOn,
      mode: input.mode,
      reference: input.reference || null,
      reason: input.reason,
      creditNoteNo,
      ...vatSplit(input.amount),
      createdBy: actor.id,
    })
    .returning({ id: refund.id });
  await tx.insert(termEntry).values({
    enrolmentId: e.id,
    term: input.term,
    amount: -input.amount,
    kind: "refund" as const,
    refundId: r!.id,
    createdBy: actor.id,
  });
  // both documents are snapshots of this moment, version 1, never superseded (ADR-026)
  const facts = await refundFacts(tx, r!.id, today);
  const store = async (kind: "refund_letter" | "credit_note", snapshot: object, templateVersion: string) => {
    const [d] = await tx
      .insert(document)
      .values({
        enrolmentId: e.id,
        kind,
        version: 1,
        snapshot,
        contentHash: contentHash(snapshot),
        templateVersion,
        reason: "refund",
        refundId: r!.id,
      })
      .returning({ id: document.id });
    return d!.id;
  };
  const letterId = await store("refund_letter", buildRefundSnapshot(facts.letter), REFUND_LETTER_TEMPLATE);
  const creditNoteId = await store("credit_note", buildCreditNoteSnapshot(facts.creditNote), CREDIT_NOTE_TEMPLATE);
  await postRefund(tx, r!.id, today);
  return { ok: true, refundId: r!.id, creditNoteNo, letterId, creditNoteId };
}

export type RequestCode = "out_of_scope" | "not_overpaid" | "over_overpaid" | "cheque_waiting" | "already_requested";
export type RequestResult = { ok: true; requestId: string } | { ok: false; code: RequestCode };
const refuseRequest = (code: RequestCode): RequestResult => ({ ok: false, code });

/**
 * The officer asks for a term's overpaid money to be paid back (the owner, 8 Dec 2026): a pending request, one per
 * term at a time, never for more than the term has overpaid now. No money moves until it is approved.
 */
export async function requestRefund(actor: AuthUser, input: RefundRequestInput): Promise<RequestResult> {
  const scope = collectionScope(actor);
  if (!scope) return refuseRequest("out_of_scope");
  return withActor(actor.id, "refund request", async (tx) => {
    const e = await lockEnrolment(tx, scope, input.enrolmentId);
    if (!e || !authorize(actor, "refund.request", { institutionId: e.institutionId }).ok)
      return refuseRequest("out_of_scope");
    const overpaid = await overpaidOf(tx, e, input.term);
    if (overpaid <= 0) return refuseRequest("not_overpaid");
    if (input.amount > overpaid) return refuseRequest("over_overpaid");
    if (input.amount > overpaid - (await unclearedIn(tx, e.id, input.term))) return refuseRequest("cheque_waiting");
    if (await hasPendingRequest(tx, e.id, input.term)) return refuseRequest("already_requested");
    const [r] = await tx
      .insert(refundRequest)
      .values({
        enrolmentId: e.id,
        institutionId: e.institutionId,
        academicYearId: e.academicYearId,
        term: input.term,
        amount: input.amount,
        reason: input.reason,
        requestedBy: actor.id,
      })
      .returning({ id: refundRequest.id });
    return { ok: true, requestId: r!.id };
  });
}

/**
 * Finds a request, locks its enrolment (the order every money action takes) and then the request itself. Null when
 * there is none or the actor may not refund in its institution.
 */
async function lockRequest(tx: Tx, actor: AuthUser, scope: SQL, requestId: string) {
  const [found] = await tx
    .select({ enrolmentId: refundRequest.enrolmentId })
    .from(refundRequest)
    .where(eq(refundRequest.id, requestId));
  if (!found) return null;
  const e = await lockEnrolment(tx, scope, found.enrolmentId);
  if (!e || !authorize(actor, "fee.refund", { institutionId: e.institutionId }).ok) return null;
  const [rq] = await tx.select().from(refundRequest).where(eq(refundRequest.id, requestId)).for("update");
  return rq ? { e, rq } : null;
}

export type ApproveCode = RefundCode | "already_decided";
export type ApproveResult = Extract<RefundResult, { ok: true }> | { ok: false; code: ApproveCode };

/**
 * Approves a request: the refund is made here, in the same transaction, for the request's term, amount and reason
 * with the approver's date, method and reference, and the request is marked approved and linked to it. Every
 * refusal of a refund applies (a term carried forward since is no longer overpaid) and leaves the request pending.
 */
export async function approveRefundRequest(
  actor: AuthUser,
  input: ApproveRequestInput,
  today: string,
): Promise<ApproveResult> {
  const scope = collectionScope(actor);
  if (!scope) return { ok: false, code: "out_of_scope" };
  try {
    return await withActor(actor.id, "refund", async (tx): Promise<ApproveResult> => {
      const found = await lockRequest(tx, actor, scope, input.requestId);
      if (!found) return { ok: false, code: "out_of_scope" };
      const { e, rq } = found;
      if (rq.status !== "pending") return { ok: false, code: "already_decided" };
      const made = await refundIn(
        tx,
        actor,
        e,
        {
          enrolmentId: e.id,
          term: rq.term as 1 | 2 | 3,
          amount: rq.amount,
          refundedOn: input.refundedOn,
          mode: input.mode,
          reference: input.reference,
          reason: rq.reason,
        },
        today,
      );
      if (!made.ok) return made; // nothing was written: the request stays pending
      await tx
        .update(refundRequest)
        .set({ status: "approved", decidedBy: actor.id, decidedAt: new Date(), refundId: made.refundId })
        .where(eq(refundRequest.id, rq.id));
      return made;
    });
  } catch (err) {
    if (err instanceof NoNumbersLeft) return { ok: false, code: "no_numbers_left" }; // the transaction rolled back
    throw err;
  }
}

export type DeclineResult = { ok: true } | { ok: false; code: "out_of_scope" | "already_decided" };

/** Declines a request with the reason the officer will read. No money moves. */
export async function declineRefundRequest(actor: AuthUser, input: DeclineRequestInput): Promise<DeclineResult> {
  const scope = collectionScope(actor);
  if (!scope) return { ok: false, code: "out_of_scope" };
  return withActor(actor.id, "refund request", async (tx): Promise<DeclineResult> => {
    const found = await lockRequest(tx, actor, scope, input.requestId);
    if (!found) return { ok: false, code: "out_of_scope" };
    if (found.rq.status !== "pending") return { ok: false, code: "already_decided" };
    await tx
      .update(refundRequest)
      .set({ status: "declined", decidedBy: actor.id, decidedAt: new Date(), declineReason: input.reason })
      .where(eq(refundRequest.id, found.rq.id));
    return { ok: true };
  });
}

export type CancelCode = "out_of_scope" | "already_cancelled" | "term_below_zero" | "no_trn" | "no_numbers_left";
/** A payment carried over from the sheet is cancelled with no credit note (no VAT of ours to reverse): both are null. */
export type CancelResult =
  { ok: true; creditNoteNo: string | null; creditNoteId: string | null } | { ok: false; code: CancelCode };
const refuseCancel = (code: CancelCode): CancelResult => ({ ok: false, code });

/**
 * Cancels a receipt (plan M14 decision 4): the payment keeps its receipt number and gets its cancellation columns
 * once, each of its `payment` entries is negated by a `cancellation` entry, and a credit note takes the next number
 * of the refunds' series. The stored receipt is never touched. Every refusal comes before the number is taken.
 * An imported payment (M16 Q7 A) is cancelled the same way but with no credit note, no number and no document: it
 * never had a receipt or VAT of ours. Either kind needs `receipt.cancel`: the admins', never the accountant's.
 */
export async function cancelReceipt(actor: AuthUser, input: CancelInput, today: string): Promise<CancelResult> {
  const scope = collectionScope(actor);
  if (!scope) return refuseCancel("out_of_scope");
  try {
    return await withActor(actor.id, "cancel", async (tx) => {
      const [found] = await tx
        .select({ enrolmentId: payment.enrolmentId })
        .from(payment)
        .where(eq(payment.id, input.paymentId));
      if (!found) return refuseCancel("out_of_scope");
      const e = await lockEnrolment(tx, scope, found.enrolmentId);
      if (!e || !authorize(actor, "receipt.cancel", { institutionId: e.institutionId }).ok)
        return refuseCancel("out_of_scope");
      await tx.select({ id: feePlan.id }).from(feePlan).where(eq(feePlan.id, e.feePlanId)).for("update");
      const [p] = await tx.select().from(payment).where(eq(payment.id, input.paymentId)).for("update");
      if (!p) return refuseCancel("out_of_scope");
      if (p.cancelledAt) return refuseCancel("already_cancelled");

      const entries = await tx
        .select({ term: termEntry.term, amount: termEntry.amount })
        .from(termEntry)
        .where(and(eq(termEntry.paymentId, p.id), eq(termEntry.kind, "payment")));
      const mine = new Map<number, number>();
      for (const x of entries) mine.set(x.term, (mine.get(x.term) ?? 0) + x.amount);
      const paid = await tx
        .select({ term: termEntry.term, sum: sql<number>`sum(${termEntry.amount})::int` })
        .from(termEntry)
        .where(eq(termEntry.enrolmentId, e.id))
        .groupBy(termEntry.term);
      for (const [term, amount] of mine) {
        const now = paid.find((r) => r.term === term)?.sum ?? 0;
        if (now - amount < 0) return refuseCancel("term_below_zero"); // P2.11: carry the money back first
      }
      let creditNoteNo: string | null = null;
      if (!p.imported) {
        const [inst] = await tx
          .select({ trn: institution.trn })
          .from(institution)
          .where(eq(institution.id, e.institutionId));
        if (!inst?.trn?.trim()) return refuseCancel("no_trn"); // a credit note is a tax document
        creditNoteNo = await takeNumber(tx, {
          institutionId: e.institutionId,
          kind: "credit_note",
          on: today,
        });
      }
      if (entries.length)
        await tx.insert(termEntry).values(
          entries.map((x) => ({
            enrolmentId: e.id,
            term: x.term,
            amount: -x.amount,
            kind: "cancellation" as const,
            paymentId: p.id,
            createdBy: actor.id,
          })),
        );
      await tx
        .update(payment)
        .set({ cancelledAt: new Date(), cancelledBy: actor.id, cancelReason: input.reason, creditNoteNo })
        .where(eq(payment.id, p.id));
      await postCancel(tx, p.id, today);
      if (!creditNoteNo) return { ok: true, creditNoteNo: null, creditNoteId: null };
      const snapshot = buildCreditNoteSnapshot(await cancelFacts(tx, p.id, today));
      const [d] = await tx
        .insert(document)
        .values({
          enrolmentId: e.id,
          kind: "credit_note",
          version: 1,
          snapshot,
          contentHash: contentHash(snapshot),
          templateVersion: CREDIT_NOTE_TEMPLATE,
          reason: "cancellation",
          paymentId: p.id,
        })
        .returning({ id: document.id });
      return { ok: true, creditNoteNo, creditNoteId: d!.id };
    });
  } catch (err) {
    if (err instanceof NoNumbersLeft) return refuseCancel("no_numbers_left"); // the transaction rolled back
    throw err;
  }
}
