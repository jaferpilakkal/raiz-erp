"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { enrolmentScope } from "@/lib/db/students";
import { today } from "@/lib/db/applications";
import { collectInput } from "@/lib/validators/collection";
import { formToObject } from "@/lib/validators/masters";
import { collectPayment, type CollectCode } from "@/lib/workflows/collection/collect";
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
