"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type Action } from "@/lib/authz";
import { emailAfter } from "@/lib/email/after";
import { institutionOf, institutionsOf, searchSiblings, type SiblingHit } from "@/lib/db/review";
import { approveInput, bulkApproveInput, discountInput, feesInput } from "@/lib/validators/fees";
import { formToObject } from "@/lib/validators/masters";
import {
  confirmInput,
  correctInput,
  documentsInput,
  noInput,
  noteInput,
  photoInput,
  reasonInput,
  sectionInputs,
  siblingQuery,
  verdictInput,
  type Section,
} from "@/lib/validators/review";
import {
  confirmApplication,
  infoReceived,
  rejectApplication,
  requestInfo,
  saveApplicationDocuments,
  saveApplicationPhoto,
  saveApplicationSection,
  setSiblingVerdict,
} from "@/lib/workflows/review";
import { approveApplication, approveMany } from "@/lib/workflows/approve";
import { correctApplication } from "@/lib/workflows/correct";
import { saveFees, saveOfficerDiscount } from "@/lib/workflows/fees";
import type { ActionResult } from "./auth";
import { refreshDashboards } from "@/lib/portals/refresh";

// Unknown, malformed and out-of-scope ids get the same answer, so a crafted id tells the caller nothing.
const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This form is not available to you." },
};

function invalid(error: z.ZodError): ActionResult {
  const fields: Record<string, string> = {};
  for (const i of error.issues) fields[i.path.join(".")] ??= i.message; // "amount.<line>" names the box that is wrong
  const message = error.issues.length === 1 ? error.issues[0].message : "Please check the highlighted fields.";
  return { ok: false, error: { code: "invalid", message, fields } };
}

/** validate → authorize against the form's own institution → one workflow → typed result (ADR-003). */
async function guarded<S extends z.ZodType, R extends ActionResult = ActionResult>(
  action: Action,
  id: unknown,
  schema: S,
  input: unknown,
  workflow: (actorId: string, id: string, data: z.output<S>) => Promise<R>,
): Promise<R | ActionResult> {
  const formId = z.uuid().safeParse(id);
  if (!formId.success) return NOT_FOUND;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const user = await requireUser();
  const institutionId = await institutionOf(formId.data);
  if (!institutionId || !authorize(user, action, { institutionId }).ok) return NOT_FOUND;
  const result = await workflow(user.id, formId.data, parsed.data);
  if (result.ok) {
    revalidatePath(`/applications/${formId.data}`, "layout");
    revalidateLists();
  }
  return result;
}

function revalidateLists() {
  refreshDashboards();
  revalidatePath("/submissions");
}

/** "Continue to fees →": the first confirmation of program · grade, type, admission number and date, then the Fees tab. */
export async function confirmAction(id: string, _prev: ActionResult | undefined, form: FormData) {
  const result = await guarded("application.review", id, confirmInput, formToObject(form), (a, i, d) =>
    confirmApplication(a, i, d, "confirm"),
  );
  if (result.ok) redirect(`/applications/${id}/fees`); // guarded accepted id as a uuid
  return result;
}

/** The same record, changed later behind its lock switch. */
export async function saveConfirmAction(id: string, form: FormData) {
  return guarded("application.review", id, confirmInput, formToObject(form), (a, i, d) =>
    confirmApplication(a, i, d, "unlock"),
  );
}

/**
 * The same record after approval (ADR-023): grade, type and date. A grade or type change answers first with the new
 * fees to check (error "check_fees" with a preview); a grade change may send the student back to screen 8's queue.
 */
export async function correctAction(id: string, form: FormData) {
  const result = await guarded("application.correct", id, correctInput, formToObject(form), correctApplication);
  if (result.ok) for (const p of ["/divisions", "/students"]) revalidatePath(p);
  return result;
}

/** One of the four locked sections of the form (student, father, mother, previous school · medical · residence). */
export async function saveSectionAction(id: string, section: Section, form: FormData) {
  const schema = Object.hasOwn(sectionInputs, section) ? sectionInputs[section] : null; // a bound arg is client data
  if (!schema) return { ok: false, error: { code: "invalid", message: "Unknown section." } } satisfies ActionResult;
  return guarded("application.unlock.details", id, schema, formToObject(form), saveApplicationSection);
}

/** The form's photo behind its lock switch (screen 5): authorized before a byte is read or stored. */
export async function savePhotoAction(id: string, form: FormData) {
  const input = form instanceof FormData ? { version: form.get("version"), photo: form.get("photo") } : {};
  return guarded("application.unlock.details", id, photoInput, input, async (actorId, formId, { version, photo }) =>
    saveApplicationPhoto(actorId, formId, version, Buffer.from(await photo.arrayBuffer())),
  );
}

/** The form's documents behind the lock switch (screen 5): the staged files' tokens, joined and stored by the workflow. */
export async function saveDocumentsAction(id: string, form: FormData) {
  return guarded("application.unlock.details", id, documentsInput, formToObject(form), saveApplicationDocuments);
}

export async function requestInfoAction(id: string, _prev: ActionResult | undefined, form: FormData) {
  return guarded("application.review", id, noteInput, formToObject(form), async (actorId, formId, data) => {
    const r = await requestInfo(actorId, formId, data);
    if (r.ok) emailAfter({ kind: "needs_info", applicationId: formId, note: data.note }, { id: actorId });
    return r;
  });
}

export async function infoReceivedAction(id: string, _prev: ActionResult | undefined, form: FormData) {
  return guarded("application.review", id, noInput, formToObject(form), (a, i) => infoReceived(a, i));
}

export async function rejectAction(id: string, _prev: ActionResult | undefined, form: FormData) {
  return guarded("application.approve", id, reasonInput, formToObject(form), async (actorId, formId, data) => {
    const r = await rejectApplication(actorId, formId, data);
    // the mail gives no reason (ADR-029): the parent asks the office
    if (r.ok) emailAfter({ kind: "rejected", applicationId: formId }, { id: actorId });
    return r;
  });
}

export async function siblingVerdictAction(id: string, _prev: ActionResult | undefined, form: FormData) {
  return guarded("application.review", id, verdictInput, formToObject(form), setSiblingVerdict);
}

/** Sibling search across every institution; returns only the five fields (data-model §8). */
export async function searchSiblingsAction(
  q: string,
  yearId?: string,
): Promise<{ ok: true; hits: SiblingHit[] } | { ok: false; error: { code: string; message: string } }> {
  const parsed = siblingQuery.safeParse(q);
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: parsed.error.issues[0].message } };
  const year = z.uuid().optional().safeParse(yearId); // the form's school year
  if (!year.success) return { ok: false, error: { code: "invalid", message: "Reload the page and search again." } };
  const user = await requireUser();
  const auth = authorize(user, "sibling.search");
  if (!auth.ok) return { ok: false, error: { code: auth.error.code, message: "You cannot search students." } };
  return { ok: true, hits: await searchSiblings(parsed.data, year.data) };
}

/** The fee list behind its lock switch (screen 6). Coordinators cannot change fees (requirements §5). */
export async function saveFeesAction(id: string, form: FormData) {
  return guarded("feePlan.unlock", id, feesInput, formToObject(form), saveFees);
}

/** The officer discount behind its lock switch (screen 6). */
export async function saveDiscountAction(id: string, form: FormData) {
  return guarded("discount.unlock", id, discountInput, formToObject(form), saveOfficerDiscount);
}

/** Approve (screen 6): an ordinary workflow button, not behind the switch. */
export async function approveAction(id: string, _prev: ActionResult | undefined, form: FormData) {
  return guarded("application.approve", id, approveInput, formToObject(form), async (actorId, formId, data) => {
    const r = await approveApplication(actorId, formId, data);
    if (r.ok) emailAfter({ kind: "approved", applicationId: formId }, { id: actorId });
    return r;
  });
}

/** Bulk approve (screen 4): every ticked form is authorized against its own institution, then approved on its own. */
export async function bulkApproveAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const parsed = bulkApproveInput.safeParse(formToObject(form));
  if (!parsed.success) return invalid(parsed.error);
  const user = await requireUser();
  const owners = await institutionsOf(parsed.data);
  const allowed = parsed.data.filter((id) => {
    const institutionId = owners.get(id);
    return institutionId !== undefined && authorize(user, "application.approve", { institutionId }).ok;
  });
  const { approved, refused, letters } = await approveMany(user.id, allowed);
  if (letters.length)
    emailAfter(
      letters.map((applicationId) => ({ kind: "approved" as const, applicationId })),
      user,
    );
  if (approved) revalidateLists();
  const hidden = parsed.data.length - allowed.length;
  const message = [
    `Approved ${approved} of ${parsed.data.length}.`,
    ...refused.map((r) => `${r.name}: ${r.message}`),
    hidden ? `${hidden} not available to you.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return approved ? { ok: true, message } : { ok: false, error: { code: "refused", message } };
}
