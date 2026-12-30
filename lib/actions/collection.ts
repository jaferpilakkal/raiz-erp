"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { paymentEnrolmentId } from "@/lib/db/collection";
import { onlineOf } from "@/lib/db/online";
import { refundRequestScope } from "@/lib/db/refund-requests";
import { enrolmentScope } from "@/lib/db/students";
import { today } from "@/lib/db/applications";
import { emailAfter } from "@/lib/email/after";
import {
  approveRequestInput,
  cancelInput,
  carryInput,
  collectInput,
  declineRequestInput,
  refundInput,
  refundRequestInput,
  discountInput,
  feeLinesInput,
  matchInput,
  payLinkInput,
} from "@/lib/validators/collection";
import { formToObject } from "@/lib/validators/masters";
import { collectPayment, type CollectCode } from "@/lib/workflows/collection/collect";
import { saveDiscount, saveFeeLines, type FeeSaveCode, type FeeSaveResult } from "@/lib/workflows/collection/fees";
import {
  approveRefundRequest,
  cancelReceipt,
  carryOverpaid,
  declineRefundRequest,
  refundOverpaid,
  requestRefund,
  type ApproveCode,
  type CancelCode,
  type CarryCode,
  type RefundCode,
  type RequestCode,
} from "@/lib/workflows/collection/money";
import {
  createPayLink,
  markPaidBack,
  matchAsked,
  matchPayment,
  type MatchCode,
} from "@/lib/workflows/collection/online";
import type { ActionResult } from "./auth";

const MESSAGE: Record<CollectCode, string> = {
  out_of_scope: "This student is not available to you.",
  invalid: "Received on cannot be after today.",
  no_trn: "Add the institution's TRN in Masters before taking payments.",
  no_cheques: "A cheque can be taken from the day Accounts starts on.",
  over_balance: "That is more than the balance left for this year.",
  no_numbers_left: "The receipt numbers for this year are used up. Set a longer format on screen 10.",
};

/** Only a refusal comes back: a saved payment redirects to F2 with its receipt open. */
export type CollectActionResult = Extract<ActionResult, { ok: false }>;

/** "Save payment" (F3): validate → authorize against the enrolment's institution → one workflow → typed result. */
export async function collectAction(_prev: unknown, form: FormData): Promise<CollectActionResult> {
  const parsed = collectInput.safeParse(formToObject(form));
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[i.path.join(".")] ??= i.message;
    // every field's message at once, so a second mistake is not found only on the next try
    const message = [...new Set(Object.values(fields))].join(" ");
    return { ok: false, error: { code: "invalid", message, fields } };
  }
  const user = await requireUser();
  const scope = await enrolmentScope(parsed.data.enrolmentId);
  if (!scope || !authorize(user, "fee.collect", { institutionId: scope.institutionId }).ok)
    return { ok: false, error: { code: "out_of_scope", message: MESSAGE.out_of_scope } };
  const r = await collectPayment(user, parsed.data, today());
  if (!r.ok) return { ok: false, error: { code: r.code, message: MESSAGE[r.code] } };
  emailAfter({ kind: "receipt", documentIds: [r.documentId] }, user);
  revalidatePath("/fee-collection");
  redirect(`/fee-collection/${parsed.data.enrolmentId}?receipt=${r.documentId}`);
}

const FEE_MESSAGE: Record<FeeSaveCode, string> = {
  out_of_scope: "This student is not available to you.",
  completed: "This student's year is completed, so its fees stay as they are.",
  not_frozen: "This student's fees are not final yet. Approve the form first.",
  stale: "Someone changed these fees since you opened them. Reload the page to see their changes.",
  invalid: "Please check the highlighted fields.",
  no_tuition_month: "Tick at least one month",
  reason_needed: "Give a reason: payments have started.",
};

/** The two F2 saves share their shape: validate → authorize against the enrolment's institution → one workflow → typed result. */
async function feeSave<S extends z.ZodType<{ enrolmentId: string }>>(
  schema: S,
  input: unknown,
  run: (user: Awaited<ReturnType<typeof requireUser>>, data: z.output<S>) => Promise<FeeSaveResult>,
): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[i.path.join(".")] ??= i.message;
    return { ok: false, error: { code: "invalid", message: [...new Set(Object.values(fields))].join(" "), fields } };
  }
  const user = await requireUser();
  const scope = await enrolmentScope(parsed.data.enrolmentId);
  if (!scope || !authorize(user, "fee.adjust", { institutionId: scope.institutionId }).ok)
    return { ok: false, error: { code: "out_of_scope", message: FEE_MESSAGE.out_of_scope } };
  const r = await run(user, parsed.data);
  if (!r.ok)
    return {
      ok: false,
      error: {
        code: r.code,
        message: FEE_MESSAGE[r.code],
        fields: r.code === "reason_needed" ? { reason: FEE_MESSAGE.reason_needed } : undefined,
      },
    };
  revalidatePath(`/fee-collection/${parsed.data.enrolmentId}`);
  revalidatePath("/fee-collection");
  return { ok: true };
}

/** F2's fee lines behind the switch (plan M13 decision 3). */
export async function feeLinesAction(input: unknown) {
  return feeSave(feeLinesInput, input, (user, data) => saveFeeLines(user, data, today()));
}

/** F2's officer discount behind the switch (decision 4). */
export async function discountAction(input: unknown) {
  return feeSave(discountInput, input, (user, data) => saveDiscount(user, data));
}

const CARRY_MESSAGE: Record<CarryCode, string> = {
  out_of_scope: "This student is not available to you.",
  refund_pending: "A refund is waiting for this term. Wait for a decision before carrying the balance.",
  no_next_term: "Term 3 has no next term to carry to.",
  not_overpaid: "Nothing is overpaid in this term any more.",
  cheque_waiting:
    "Part of this money is a cheque that has not cleared yet. Carry it once the cheque is settled in Accounts.",
  changed: "The overpaid amount has changed. Check the figure and carry again.",
};

/** "Carry to Term n" (F2): validate → authorize against the enrolment's institution → one workflow → typed result. */
export async function carryAction(input: unknown): Promise<ActionResult> {
  const parsed = carryInput.safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[i.path.join(".")] ??= i.message;
    return { ok: false, error: { code: "invalid", message: "Choose a term before Term 3.", fields } };
  }
  const user = await requireUser();
  const scope = await enrolmentScope(parsed.data.enrolmentId);
  if (!scope || !authorize(user, "fee.carry", { institutionId: scope.institutionId }).ok)
    return { ok: false, error: { code: "out_of_scope", message: CARRY_MESSAGE.out_of_scope } };
  const r = await carryOverpaid(user, parsed.data);
  if (!r.ok) return { ok: false, error: { code: r.code, message: CARRY_MESSAGE[r.code] } };
  revalidatePath(`/fee-collection/${parsed.data.enrolmentId}`);
  revalidatePath("/fee-collection");
  return { ok: true };
}

const REFUND_MESSAGE: Record<RefundCode, string> = {
  out_of_scope: "This student is not available to you.",
  invalid: "Check the refund details and try again.",
  not_overpaid: "Nothing is overpaid in this term any more.",
  over_overpaid: "The refund is more than the term has overpaid.",
  cheque_waiting:
    "Part of this money is a cheque that has not cleared yet. Refund it once the cheque is settled in Accounts.",
  no_trn: "Set the institution's TRN on screen 10 before recording a refund.",
  no_numbers_left: "No credit note numbers are left this year. Set a longer format on screen 10.",
};

/** "Record refund" (F5, whoever holds `fee.refund`): validate → authorize against the enrolment's institution → one workflow → typed result. */
export async function refundAction(input: unknown): Promise<ActionResult> {
  const day = today();
  const parsed = refundInput(day).safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[i.path.join(".")] ??= i.message;
    return { ok: false, error: { code: "invalid", message: REFUND_MESSAGE.invalid, fields } };
  }
  const user = await requireUser();
  const scope = await enrolmentScope(parsed.data.enrolmentId);
  if (!scope || !authorize(user, "fee.refund", { institutionId: scope.institutionId }).ok)
    return { ok: false, error: { code: "out_of_scope", message: REFUND_MESSAGE.out_of_scope } };
  const r = await refundOverpaid(user, parsed.data, day);
  if (!r.ok) return { ok: false, error: { code: r.code, message: REFUND_MESSAGE[r.code] } };
  emailAfter({ kind: "refund", documentIds: [r.letterId, r.creditNoteId] }, user);
  revalidatePath(`/fee-collection/${parsed.data.enrolmentId}`);
  revalidatePath("/fee-collection");
  revalidatePath("/fee-collection/payments");
  return { ok: true };
}

const REQUEST_MESSAGE: Record<RequestCode | "invalid", string> = {
  out_of_scope: "This student is not available to you.",
  invalid: "Check the amount and the reason and try again.",
  not_overpaid: "Nothing is overpaid in this term any more.",
  over_overpaid: "The request is more than the term has overpaid.",
  cheque_waiting:
    "Part of this money is a cheque that has not cleared yet. Ask for it once the cheque is settled in Accounts.",
  already_requested: "A refund is already requested for this term.",
};

const issues = (error: z.ZodError) => {
  const fields: Record<string, string> = {};
  for (const i of error.issues) fields[i.path.join(".")] ??= i.message;
  return fields;
};

/** "Request refund" (F2, the officer): validate → authorize against the enrolment's institution → one workflow → typed result. */
export async function requestRefundAction(input: unknown): Promise<ActionResult> {
  const parsed = refundRequestInput.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: { code: "invalid", message: REQUEST_MESSAGE.invalid, fields: issues(parsed.error) } };
  const user = await requireUser();
  const scope = await enrolmentScope(parsed.data.enrolmentId);
  if (!scope || !authorize(user, "refund.request", { institutionId: scope.institutionId }).ok)
    return { ok: false, error: { code: "out_of_scope", message: REQUEST_MESSAGE.out_of_scope } };
  const r = await requestRefund(user, parsed.data);
  if (!r.ok) return { ok: false, error: { code: r.code, message: REQUEST_MESSAGE[r.code] } };
  emailAfter({ kind: "refund_requested", requestId: r.requestId }, user);
  revalidatePath(`/fee-collection/${parsed.data.enrolmentId}`);
  revalidatePath("/fee-collection/refund-requests");
  return { ok: true, message: "Refund requested." };
}

const DECIDE_MESSAGE: Record<ApproveCode, string> = {
  ...REFUND_MESSAGE,
  out_of_scope: "This request is not available to you.",
  not_overpaid: "This term is no longer overpaid. Decline the request.",
  over_overpaid: "The term is now overpaid by less than was asked. Decline the request.",
  already_decided: "This request is already decided.",
};

/** After a decision: the student's fees, the lists and the requests page (its sidebar count is the layout's). */
function decided(enrolmentId: string) {
  revalidatePath(`/fee-collection/${enrolmentId}`);
  revalidatePath("/fee-collection");
  revalidatePath("/fee-collection/payments");
  revalidatePath("/fee-collection/refund-requests");
}

/** "Approve" (Refund requests): validate → authorize against the request's institution → one workflow → typed result. */
export async function approveRefundRequestAction(input: unknown): Promise<ActionResult> {
  const day = today();
  const parsed = approveRequestInput(day).safeParse(input);
  if (!parsed.success)
    return { ok: false, error: { code: "invalid", message: REFUND_MESSAGE.invalid, fields: issues(parsed.error) } };
  const user = await requireUser();
  const scope = await refundRequestScope(parsed.data.requestId);
  if (!scope || !authorize(user, "fee.refund", { institutionId: scope.institutionId }).ok)
    return { ok: false, error: { code: "out_of_scope", message: DECIDE_MESSAGE.out_of_scope } };
  const r = await approveRefundRequest(user, parsed.data, day);
  if (!r.ok) return { ok: false, error: { code: r.code, message: DECIDE_MESSAGE[r.code] } };
  emailAfter({ kind: "refund", documentIds: [r.letterId, r.creditNoteId] }, user);
  decided(scope.enrolmentId);
  return { ok: true, message: `Refund recorded: credit note ${r.creditNoteNo}.` };
}

/** "Decline" (Refund requests): validate → authorize against the request's institution → one workflow → typed result. */
export async function declineRefundRequestAction(input: unknown): Promise<ActionResult> {
  const parsed = declineRequestInput.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: { code: "invalid", message: "Give the reason for declining.", fields: issues(parsed.error) },
    };
  const user = await requireUser();
  const scope = await refundRequestScope(parsed.data.requestId);
  if (!scope || !authorize(user, "fee.refund", { institutionId: scope.institutionId }).ok)
    return { ok: false, error: { code: "out_of_scope", message: DECIDE_MESSAGE.out_of_scope } };
  const r = await declineRefundRequest(user, parsed.data);
  if (!r.ok) return { ok: false, error: { code: r.code, message: DECIDE_MESSAGE[r.code] } };
  decided(scope.enrolmentId);
  return { ok: true, message: "Request declined." };
}

const CANCEL_MESSAGE: Record<CancelCode | "invalid", string> = {
  out_of_scope: "This payment is not available to you.",
  invalid: "Give the reason for cancelling this payment.",
  already_cancelled: "This payment is already cancelled.",
  term_below_zero:
    "Part of this payment has since been carried to the next term or refunded, so it cannot be cancelled. Put a mistake right with a refund or a new payment.",
  no_trn: "Set the institution's TRN on screen 10 before cancelling a receipt.",
  no_numbers_left: "No credit note numbers are left this year. Set a longer format on screen 10.",
};

/** "Cancel receipt" (F2, the admins): validate → authorize against the payment's institution → one workflow → typed result. */
export async function cancelReceiptAction(input: unknown): Promise<ActionResult> {
  const parsed = cancelInput.safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[i.path.join(".")] ??= i.message;
    return { ok: false, error: { code: "invalid", message: CANCEL_MESSAGE.invalid, fields } };
  }
  const user = await requireUser();
  const enrolmentId = await paymentEnrolmentId(parsed.data.paymentId);
  const scope = enrolmentId && (await enrolmentScope(enrolmentId));
  if (!enrolmentId || !scope || !authorize(user, "receipt.cancel", { institutionId: scope.institutionId }).ok)
    return { ok: false, error: { code: "out_of_scope", message: CANCEL_MESSAGE.out_of_scope } };
  const r = await cancelReceipt(user, parsed.data, today());
  if (!r.ok) return { ok: false, error: { code: r.code, message: CANCEL_MESSAGE[r.code] } };
  // a carried-over payment has no receipt and no credit note: nothing to send
  if (r.creditNoteId) emailAfter({ kind: "cancelled", documentIds: [r.creditNoteId] }, user);
  revalidatePath(`/fee-collection/${enrolmentId}`);
  revalidatePath("/fee-collection");
  revalidatePath("/fee-collection/payments");
  return { ok: true };
}

const MATCH_MESSAGE: Record<MatchCode | CollectCode, string> = {
  ...MESSAGE,
  out_of_scope: "This payment or student is not available to you.",
  decided: "Somebody has decided this payment meanwhile.",
  not_dirhams: "Only whole dirhams can be given to a student. It can be paid back in Nomod.",
  not_asked: "What was paid is not what was asked. Give it to a student, or pay it back.",
  over_balance: "The payment is more than this student owes. Choose another, or pay it back.",
};
const matchRefused = (code: MatchCode | CollectCode): ActionResult => ({
  ok: false,
  error: { code, message: MATCH_MESSAGE[code] },
});

/** "For a student": the whole payment becomes a receipt of theirs, mailed as every receipt. */
export async function matchAction(
  paymentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const parsed = matchInput.safeParse({ id: paymentId, enrolmentId: form.get("enrolmentId") ?? "" });
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: "Choose the student." } };
  const user = await requireUser();
  const p = await onlineOf(parsed.data.id);
  if (!p || !authorize(user, "fee.collect", { institutionId: p.institutionId }).ok) return matchRefused("out_of_scope");
  const r = await matchPayment(user, parsed.data);
  if (!r.ok) return matchRefused(r.code);
  emailAfter(
    r.receipts.map((id) => ({ kind: "receipt" as const, documentIds: [id] })),
    user,
  );
  revalidatePath("/fee-collection", "layout");
  return { ok: true, message: "Receipt made." };
}

/** "For the children it was paid for": each their part, a receipt each. */
export async function matchAskedAction(paymentId: string): Promise<ActionResult> {
  const id = z.uuid().safeParse(paymentId);
  const user = await requireUser();
  const p = id.success ? await onlineOf(id.data) : null;
  if (!p || !authorize(user, "fee.collect", { institutionId: p.institutionId }).ok) return matchRefused("out_of_scope");
  const r = await matchAsked(user, p.id);
  if (!r.ok)
    return r.code === "over_balance"
      ? {
          ok: false,
          error: { code: r.code, message: "One of these children owes less than their part now. Nothing was placed." },
        }
      : matchRefused(r.code);
  emailAfter(
    r.receipts.map((documentId) => ({ kind: "receipt" as const, documentIds: [documentId] })),
    user,
  );
  revalidatePath("/fee-collection", "layout");
  return { ok: true, message: "Receipts made." };
}

/** "Pay it back": done in Nomod, then marked here. */
export async function paidBackAction(paymentId: string): Promise<ActionResult> {
  const id = z.uuid().safeParse(paymentId);
  const user = await requireUser();
  const p = id.success ? await onlineOf(id.data) : null;
  if (!p || !authorize(user, "fee.refund", { institutionId: p.institutionId }).ok) return matchRefused("out_of_scope");
  const r = await markPaidBack(user, p.id);
  if (!r.ok) return matchRefused(r.code);
  revalidatePath("/fee-collection", "layout");
  return { ok: true, message: "Marked as paid back." };
}

/** "Copy the link" on a fee account: a new link each time, since only a link's hash is kept. */
export async function payLinkAction(
  input: unknown,
): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const parsed = payLinkInput.safeParse(input);
  const user = await requireUser();
  const scope = parsed.success ? await enrolmentScope(parsed.data.enrolmentId) : null;
  if (!parsed.success || !scope || !authorize(user, "fee.collect", { institutionId: scope.institutionId }).ok)
    return { ok: false, message: MESSAGE.out_of_scope };
  const r = await createPayLink(user, parsed.data);
  if (r.ok) return r;
  const why = { out_of_scope: MESSAGE.out_of_scope, off: "Paying online is not open.", nothing: "Nothing is to pay now." }; // prettier-ignore
  return { ok: false, message: why[r.code] };
}
