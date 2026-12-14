"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type Action, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { formatDate } from "@/lib/format";
import { FORMS } from "@/lib/books/forms";
import {
  accountChoiceInput,
  adjustmentInput,
  closeDayInput,
  entryInput,
  flagInput,
  itemNoteInput,
  moneyAccountsInput,
  namesInput,
  openingInput,
  reverseInput,
  settleFlagInput,
  settleInput,
} from "@/lib/validators/books";
import { formToObject } from "@/lib/validators/masters";
import { chooseAccount, closeDay, flagReceipt, settleFlag } from "@/lib/workflows/books/day";
import { addAdjustment, addEntry } from "@/lib/workflows/books/entries";
import { reverseEntry } from "@/lib/workflows/books/reverse";
import type { BooksResult } from "@/lib/workflows/books/run";
import { saveItemNote, settlePayout } from "@/lib/workflows/books/settle";
import {
  saveCategories,
  saveDirectors,
  saveMoneyAccounts,
  saveOpening,
  saveSupplier,
} from "@/lib/workflows/books/setup";
import type { ActionResult } from "./auth";

/** validate → authorize in the form's institution → one workflow → typed result. */
async function guarded<S extends z.ZodType<{ institutionId: string }>>(
  action: Action,
  schema: S,
  institutionId: string,
  form: FormData,
  workflow: (actorId: string, data: z.output<S>, user: AuthUser) => Promise<BooksResult>,
): Promise<ActionResult> {
  const parsed = schema.safeParse({ ...formToObject(form), institutionId });
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[i.path.join(".")] ??= i.message;
    return { ok: false, error: { code: "invalid", message: [...new Set(Object.values(fields))].join(" "), fields } };
  }
  const user = await requireUser();
  if (!authorize(user, action, { institutionId: parsed.data.institutionId }).ok)
    return { ok: false, error: { code: "out_of_scope", message: "You cannot change this." } };
  const r = await workflow(user.id, parsed.data, user);
  if (r.ok) revalidatePath("/accounts", "layout");
  return r;
}

export async function saveOpeningAction(institutionId: string, form: FormData) {
  return guarded("accounts.manage", openingInput, institutionId, form, (id, d) => saveOpening(id, d, today()));
}
export async function saveMoneyAccountsAction(institutionId: string, form: FormData) {
  return guarded("accounts.manage", moneyAccountsInput, institutionId, form, saveMoneyAccounts);
}
export async function saveDirectorsAction(institutionId: string, form: FormData) {
  return guarded("accounts.manage", namesInput, institutionId, form, saveDirectors);
}
/** The accountant's and the admins' own list (§2.13). */
export async function saveCategoriesAction(institutionId: string, form: FormData) {
  return guarded("accounts.use", namesInput, institutionId, form, saveCategories);
}

/** A supplier's or customer's name, behind the switch on their book (A7). */
export async function saveSupplierAction(institutionId: string, form: FormData) {
  return guarded("accounts.use", namesInput, institutionId, form, saveSupplier);
}

/** One of the Add forms (A2): the form's name travels in it, so one action serves them all. */
export async function addEntryAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded("accounts.use", entryInput, institutionId, form, (id, d) => addEntry(id, d, today()));
  return r.ok ? { ok: true, message: `${FORMS[form.get("form") as keyof typeof FORMS].label}: saved.` } : r;
}

export async function addAdjustmentAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded("accounts.manage", adjustmentInput, institutionId, form, (id, d) =>
    addAdjustment(id, d, today()),
  );
  return r.ok ? { ok: true, message: "Adjustment entry: saved." } : r;
}

export async function reverseEntryAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded("accounts.use", reverseInput, institutionId, form, (id, d, user) =>
    reverseEntry(id, d, today(), authorize(user, "accounts.manage", d).ok),
  );
  return r.ok ? { ok: true, message: "Reversed: the opposite entry is dated today." } : r;
}

/** Day close (A4). What was entered during the count comes with the refusal, so the figures are looked at again. */
export async function closeDayAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded("accounts.use", closeDayInput, institutionId, form, (id, d) => closeDay(id, d, today()));
  if (!r.ok && r.error.code === "moved") revalidatePath("/accounts", "layout");
  return r.ok ? { ok: true, message: `${formatDate(String(form.get("day")))} is closed.` } : r;
}
export async function chooseAccountAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded("accounts.use", accountChoiceInput, institutionId, form, (id, d) =>
    chooseAccount(id, d, today()),
  );
  return r.ok ? { ok: true, message: "Account chosen." } : r;
}
export async function flagReceiptAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded("accounts.use", flagInput, institutionId, form, flagReceipt);
  return r.ok ? { ok: true, message: "Flagged." } : r;
}
/** Open to the collector too (§2.13): the workflow keeps them to the flags on what they took themselves. */
export async function settleFlagAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const anyone = authorize(await requireUser(), "accounts.use", { institutionId }).ok;
  const r = await guarded("payment.log", settleFlagInput, institutionId, form, (id, d) => settleFlag(id, d, anyone));
  if (r.ok) revalidatePath("/fee-collection/payments");
  return r.ok ? { ok: true, message: "Flag settled." } : r;
}

export async function settlePayoutAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded("accounts.use", settleInput, institutionId, form, (id, d) => settlePayout(id, d, today()));
  return r.ok ? { ok: true, message: "Settled." } : r;
}
export async function saveItemNoteAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded("accounts.use", itemNoteInput, institutionId, form, saveItemNote);
  return r.ok ? { ok: true, message: "Note saved." } : r;
}
