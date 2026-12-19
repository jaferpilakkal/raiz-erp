"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, may } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { institutionOf } from "@/lib/db/review";
import { enrolmentScope } from "@/lib/db/students";
import { pickYears } from "@/lib/db/years";
import { readDocument } from "@/lib/documents/read";
import { emailAfter } from "@/lib/email/after";
import { emailOn } from "@/lib/email/mailer";
import { parseCollectionFilters, remindInput } from "@/lib/validators/collection";
import { formToObject } from "@/lib/validators/masters";
import { feeReminders, sendEmail, type SendOutcome } from "@/lib/workflows/email";
import type { ActionResult } from "./auth";

const refuse = (code: string, message: string): ActionResult => ({ ok: false, error: { code, message } });
// Unknown, malformed and out-of-scope ids get the same answer, so a crafted id tells the caller nothing.
const NOT_FOUND = refuse("not_found", "This is not available to you.");

/** What the member of staff is told once the mail server has answered. */
function said(r: SendOutcome): ActionResult {
  if (!("sent" in r))
    return r.state === "off"
      ? refuse("off", "Email is not set up.")
      : r.state === "gone"
        ? NOT_FOUND
        : refuse("no_address", "No email on file for the parents.");
  if (r.state === "failed") return refuse("failed", `Could not be sent to ${r.failed.join(", ")}. Try again.`);
  const failed = r.failed.length ? ` Failed: ${r.failed.join(", ")}.` : "";
  return { ok: true, message: `Emailed to ${r.sent.join(", ")}.${failed}` };
}

/** "Send again" on a payment (F2): whoever may read the receipt may mail it to the parents; it goes out as a COPY once the original is out. */
export async function sendReceiptAction(documentId: string): Promise<ActionResult> {
  const user = await requireUser();
  const doc = await readDocument(user, documentId); // the receipt's own rule: within the fee lists' scope
  const scope = doc?.kind === "receipt" ? await enrolmentScope(doc.enrolmentId) : null;
  if (!doc || !scope || !authorize(user, "fee.read", { institutionId: scope.institutionId }).ok) return NOT_FOUND;
  const r = await sendEmail({ kind: "receipt", documentIds: [doc.id] }, user);
  revalidatePath(`/fee-collection/${doc.enrolmentId}`);
  return said(r);
}

/** "Send to parents" on the Letter tab (screen 7): the current letter, to whoever reviews that form. */
export async function sendLetterAction(applicationId: string): Promise<ActionResult> {
  const id = z.uuid().safeParse(applicationId);
  const user = await requireUser();
  const institutionId = id.success ? await institutionOf(id.data) : null;
  if (!id.success || !institutionId || !authorize(user, "application.review", { institutionId }).ok) return NOT_FOUND;
  const r = await sendEmail({ kind: "approved", applicationId: id.data }, user);
  revalidatePath(`/applications/${id.data}/letter`);
  return said(r);
}

/**
 * "Send fee reminder" on F1's Pending tab: the ticked students (the header box ticks all shown), at most 200 at a
 * time. The amounts are worked out again on the server under the list's own filters; the mails go out after the
 * answer.
 */
export async function sendRemindersAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const input = formToObject(form);
  const parsed = remindInput.safeParse(input);
  if (!parsed.success) return refuse("invalid", parsed.error.issues[0]!.message);
  const user = await requireUser();
  if (!may(user, "fee.read")) return NOT_FOUND;
  if (!emailOn()) return refuse("off", "Email is not set up.");
  const { year, ...f } = parseCollectionFilters(input as Record<string, string>);
  const { yearIds } = await pickYears(user, "fee.read", { ...f, year }, today());
  const owing = (await feeReminders(user, { ...f, yearIds }, parsed.data, today())).filter(
    (r) => authorize(user, "fee.read", { institutionId: r.institutionId }).ok,
  );
  const jobs = owing.flatMap((r) => (r.job ? [r.job] : []));
  const none = owing.length - jobs.length;
  if (!jobs.length)
    return refuse(
      "no_address",
      none ? "No email on file for these students." : "Nothing is pending for these students.",
    );
  emailAfter(jobs, user);
  const students = (n: number) => `${n} ${n === 1 ? "student" : "students"}`;
  return {
    ok: true,
    message: `Sending a reminder for ${students(jobs.length)}.${none ? ` No email on file for ${students(none)}.` : ""}`,
  };
}
