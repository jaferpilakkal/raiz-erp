"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { paymentEnrolmentId } from "@/lib/db/collection";
import { enrolmentScope } from "@/lib/db/students";
import { today } from "@/lib/db/applications";
import {
  cancelInput,
  carryInput,
  collectInput,
  refundInput,
  discountInput,
  feeLinesInput,
} from "@/lib/validators/collection";
import { formToObject } from "@/lib/validators/masters";
import { collectPayment, type CollectCode } from "@/lib/workflows/collection/collect";
import { saveDiscount, saveFeeLines, type FeeSaveCode, type FeeSaveResult } from "@/lib/workflows/collection/fees";
import {
  cancelReceipt,
  carryOverpaid,
  refundOverpaid,
  type CancelCode,
  type CarryCode,
  type RefundCode,
} from "@/lib/workflows/collection/money";
import type { ActionResult } from "./auth";

const MESSAGE: Record<CollectCode, string> = {
  out_of_scope: "This student is not available to you.",
  invalid: "Received on cannot be after today.",
  no_trn: "Set the TRN on screen 10 first.",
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
  revalidatePath("/fee-collection");
  redirect(`/fee-collection/${parsed.data.enrolmentId}?receipt=${r.documentId}`);
}

const FEE_MESSAGE: Record<FeeSaveCode, string> = {
  out_of_scope: "This student is not available to you.",
  not_frozen: "This student's fees are not final yet. Approve the form first.",
  stale: "Someone changed these fees since you opened them. Reload the page to see their changes.",
  invalid: "Please check the highlighted fields.",
  reason_needed: "Give a reason: payments have started.",
  area_in_plan: "This area is already in the plan. Tick its months instead.",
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
  no_next_term: "Term 3 has no next term to carry to.",
  not_overpaid: "Nothing is overpaid in this term any more.",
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
  no_trn: "Set the institution's TRN on screen 10 before recording a refund.",
  no_numbers_left: "No credit note numbers are left this year. Set a longer format on screen 10.",
};

/** "Record refund" (F5, super admin): validate → authorize against the enrolment's institution → one workflow → typed result. */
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
  revalidatePath(`/fee-collection/${parsed.data.enrolmentId}`);
  revalidatePath("/fee-collection");
  revalidatePath("/fee-collection/payments");
  return { ok: true };
}

const CANCEL_MESSAGE: Record<CancelCode | "invalid", string> = {
  out_of_scope: "This receipt is not available to you.",
  invalid: "Give the reason for cancelling this receipt.",
  already_cancelled: "This receipt is already cancelled.",
  imported: "A payment carried over from the sheet has no receipt to cancel here.",
  term_below_zero:
    "Part of this payment has since been carried to the next term or refunded, so it cannot be cancelled. Put a mistake right with a refund or a new payment.",
  no_trn: "Set the institution's TRN on screen 10 before cancelling a receipt.",
  no_numbers_left: "No credit note numbers are left this year. Set a longer format on screen 10.",
};

/** "Cancel receipt" (F2, super admin): validate → authorize against the payment's institution → one workflow → typed result. */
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
  if (!enrolmentId || !scope || !authorize(user, "fee.refund", { institutionId: scope.institutionId }).ok)
    return { ok: false, error: { code: "out_of_scope", message: CANCEL_MESSAGE.out_of_scope } };
  const r = await cancelReceipt(user, parsed.data, today());
  if (!r.ok) return { ok: false, error: { code: r.code, message: CANCEL_MESSAGE[r.code] } };
  revalidatePath(`/fee-collection/${enrolmentId}`);
  revalidatePath("/fee-collection");
  revalidatePath("/fee-collection/payments");
  return { ok: true };
}
