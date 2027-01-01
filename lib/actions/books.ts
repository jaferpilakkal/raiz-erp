"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type Action, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { formatDate, formatMonth } from "@/lib/format";
import { FORMS } from "@/lib/books/forms";
import {
  accountChoiceInput,
  adjustmentInput,
  bankLineInput,
  closeDayInput,
  closeMonthInput,
  entryInput,
  finishMatchInput,
  flagInput,
  itemNoteInput,
  lookInput,
  moneyAccountsInput,
  namesInput,
  openingInput,
  reverseInput,
  setAsideInput,
  settleFlagInput,
  settleInput,
  tickInput,
} from "@/lib/validators/books";
import { formToObject } from "@/lib/validators/masters";
import { chooseAccount, closeDay, flagReceipt, settleFlag } from "@/lib/workflows/books/day";
import { addAdjustment, addEntry, lookedAt } from "@/lib/workflows/books/entries";
import { addBankLine, closeMonth, finishMatch, tickLine } from "@/lib/workflows/books/month";
import { reverseEntry } from "@/lib/workflows/books/reverse";
import type { BooksResult } from "@/lib/workflows/books/run";
import { setAside } from "@/lib/workflows/books/set-aside";
import { saveItemNote, settlePayout } from "@/lib/workflows/books/settle";
import {
  saveCategories,
  saveDirectors,
  saveIncomeCategories,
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
/** The accountant's and the admins' own lists (§2.13). */
export async function saveCategoriesAction(institutionId: string, form: FormData) {
  return guarded("accounts.use", namesInput, institutionId, form, saveCategories);
}
export async function saveIncomeCategoriesAction(institutionId: string, form: FormData) {
  return guarded("accounts.use", namesInput, institutionId, form, saveIncomeCategories);
}

/** A supplier's or customer's name, behind the switch on their book (A7). */
export async function saveSupplierAction(institutionId: string, form: FormData) {
  return guarded("accounts.use", namesInput, institutionId, form, saveSupplier);
}

/** Update (A1): reserved cash, or what the bank holds. */
export async function setAsideAction(institutionId: string, _prev: ActionResult | undefined, form: FormData) {
  return guarded("accounts.use", setAsideInput, institutionId, form, (id, d) => setAside(id, d, today()));
}

/** One of the Add forms (A2): the form's name travels in it, so one action serves them all. */
export async function addEntryAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded("accounts.use", entryInput, institutionId, form, (id, d) => addEntry(id, d, today()));
  return r.ok ? { ok: true, message: `${FORMS[form.get("form") as keyof typeof FORMS].entry}: saved.` } : r;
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

/** Look (A1): what the other institution entered here is marked as seen, and Entries opens on its month. */
export async function lookAtEntryAction(institutionId: string, entryId: string, month: string): Promise<void> {
  const look = lookInput.safeParse({ institutionId, entryId, month });
  const user = await requireUser();
  if (!look.success || !authorize(user, "accounts.use", { institutionId }).ok) return;
  await lookedAt(user.id, look.data);
  revalidatePath("/accounts", "layout");
  redirect(`/accounts/entries?${new URLSearchParams({ institution: institutionId, month })}`);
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
  let sent: boolean | undefined;
  const r = await guarded("accounts.use", closeDayInput, institutionId, form, async (id, d, user) => {
    const closed = await closeDay(id, d, today(), { differs: authorize(user, "accounts.manage", d).ok });
    sent = closed.sent;
    return closed;
  });
  if (!r.ok && r.error.code === "moved") revalidatePath("/accounts", "layout");
  if (!r.ok) return r;
  return { ok: true, message: sent ? "Sent to super admin." : `${formatDate(String(form.get("day")))} is closed.` };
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
  const user = await requireUser();
  const anyone = authorize(user, "accounts.use", { institutionId }).ok;
  const collects = authorize(user, "fee.collect", { institutionId }).ok;
  const r = await guarded("payment.log", settleFlagInput, institutionId, form, (id, d) =>
    settleFlag(id, d, anyone, collects),
  );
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

/** Bank match (A8): each tick is kept as it is made. */
export async function tickLineAction(institutionId: string, form: FormData) {
  return guarded("accounts.use", tickInput, institutionId, form, tickLine);
}
export async function finishMatchAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded("accounts.use", finishMatchInput, institutionId, form, (id, d) =>
    finishMatch(id, d, today()),
  );
  return r.ok ? { ok: true, message: `${formatMonth(String(form.get("month")))} is matched.` } : r;
}
export async function addBankLineAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded("accounts.use", bankLineInput, institutionId, form, (id, d) => addBankLine(id, d, today()));
  return r.ok ? { ok: true, message: "Added and ticked." } : r;
}
export async function closeMonthAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded("accounts.use", closeMonthInput, institutionId, form, (id, d) => closeMonth(id, d, today()));
  return r.ok ? { ok: true, message: `${formatMonth(String(form.get("month")))} is closed.` } : r;
}
