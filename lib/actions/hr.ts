"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type Action } from "@/lib/authz";
import { slipLines } from "@/lib/db/email";
import { appraisalOf } from "@/lib/db/hr/appraisals";
import { leaveInstitution } from "@/lib/db/hr/leave";
import { adjustmentInstitution, advanceInstitution, runInstitution } from "@/lib/db/hr/salaries";
import { personInstitution, staffInstitution } from "@/lib/db/hr/scope";
import { FOUND, findPeople, type Found } from "@/lib/db/hr/staff";
import { emailAfter } from "@/lib/email/after";
import { fills } from "@/lib/hr/appraisal";
import { FILES_OF, type FilesOf } from "@/lib/hr/labels";
import {
  addStaffInput,
  addWarningInput,
  advanceInput,
  arrearInput,
  bonusInput,
  comeBackInput,
  deductionInput,
  fillAppraisalInput,
  finalizeInput,
  finalizeLastInput,
  findStaffInput,
  finishAppraisalInput,
  holidaysInput,
  hrListsInput,
  joinInput,
  linkInput,
  leaveInput,
  leavingInput,
  paidInput,
  payAdvanceInput,
  salaryInput,
  sendBackInput,
  staffFilesInput,
  staffInputs,
  startAppraisalInput,
  startEmploymentInput,
  type StaffSection,
  verifyInput,
  warningsInput,
} from "@/lib/validators/hr";
import { formToObject, staffAccessInput } from "@/lib/validators/masters";
import type { BooksResult } from "@/lib/workflows/books/run";
import { fillAppraisal, finishAppraisal, removeAppraisal, sendBackAppraisal, startAppraisal } from "@/lib/workflows/hr/appraisals"; // prettier-ignore
import { finalizeLast, finalizeMonth, markPaid, payAdvance } from "@/lib/workflows/hr/finalize";
import { addLeave, removeLeave, saveHolidays, verifyLeave } from "@/lib/workflows/hr/leave";
import { makeActiveAgain, removeStaff, startEmployment, takeBackLeaving } from "@/lib/workflows/hr/leaving";
import { saveHrLists } from "@/lib/workflows/hr/lists";
import { inviteToLogin, saveStaffLogin } from "@/lib/workflows/hr/login";
import { addAdjustments, addAdvance, removeAdjustment, removeAdvance } from "@/lib/workflows/hr/salary";
import { addStaff, saveSalary, saveStaffFiles, saveStaffSection } from "@/lib/workflows/hr/staff";
import { confirmJoin, linkLogins } from "@/lib/workflows/hr/start";
import { addWarning, saveWarnings } from "@/lib/workflows/hr/warnings";
import type { ActionResult } from "./auth";

// Unknown, malformed and out-of-scope ids get the same answer, so a crafted id tells the caller nothing.
type Refused = Extract<ActionResult, { ok: false }>;
const NOT_FOUND: Refused = { ok: false, error: { code: "not_found", message: "This is not available to you." } };

/** validate → authorize in `institution` → one workflow → typed result. */
async function guarded<S extends z.ZodType, R extends BooksResult>(
  action: Action,
  schema: S,
  form: FormData,
  institution: (data: z.output<S>) => Promise<string | null>,
  workflow: (actorId: string, data: z.output<S>) => Promise<R>,
  add: Record<string, string> = {},
): Promise<R | Refused> {
  const parsed = schema.safeParse({ ...formToObject(form), ...add });
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[i.path.join(".")] ??= i.message;
    return { ok: false, error: { code: "invalid", message: [...new Set(Object.values(fields))].join(". "), fields } };
  }
  const user = await requireUser();
  const institutionId = await institution(parsed.data);
  if (!institutionId || !authorize(user, action, { institutionId }).ok) return NOT_FOUND;
  const r = await workflow(user.id, parsed.data);
  if (r.ok) revalidatePath("/hr", "layout");
  return r;
}

const isId = (v: string) => z.uuid().safeParse(v).success;
const employer = (employmentId: string) => async () => (isId(employmentId) ? staffInstitution(employmentId) : null);
/** Of what is the person's own: their HR now, not of every institution that ever employed them (B1). */
const employerNow = (employmentId: string) => async () => (isId(employmentId) ? personInstitution(employmentId) : null);

/** Of the person the form names: the checked value, which is what is saved, never the form's own (it may hold two). */
const employerNamed = (d: { employmentId: string }) => staffInstitution(d.employmentId);

/** The photo of a form, read only once its sender may save it; its bytes are checked by the workflow. */
async function photoOf(form: FormData): Promise<Buffer | null> {
  const file = form instanceof FormData ? form.get("photo") : null;
  return file instanceof File && file.size ? Buffer.from(await file.arrayBuffer()) : null;
}

export type FindResult = { ok: true; found: Found[]; byName: boolean; more: boolean } | Refused;
/** Find the person first (H4), in both institutions. What was typed stays out of the address. */
export async function findStaffAction(
  institutionId: string,
  _prev: FindResult | undefined,
  form: FormData,
): Promise<FindResult> {
  const parsed = findStaffInput.safeParse(formToObject(form));
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: parsed.error.issues[0].message } };
  const user = await requireUser();
  if (!isId(institutionId) || !authorize(user, "hr.manage", { institutionId }).ok) return NOT_FOUND;
  const found = await findPeople(parsed.data, institutionId);
  return { ok: true, found, byName: !parsed.data.emiratesId, more: found.length === FOUND };
}

/** Start an employment here of a person Raiz knows (H4): saved, its profile opens. */
export async function startEmploymentAction(
  institutionId: string,
  staffId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  if (!isId(staffId)) return NOT_FOUND;
  const r = await guarded(
    "hr.manage",
    startEmploymentInput,
    form,
    async () => institutionId,
    (actorId, data) => startEmployment(actorId, staffId, data),
    { institutionId },
  );
  if (r.ok && "id" in r && r.id) redirect(`/hr/staff/${r.id}`);
  return r;
}

/** Add a staff member (H4): saved, their profile opens. */
export async function addStaffAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded(
    "hr.manage",
    addStaffInput,
    form,
    async () => institutionId,
    async (actorId, data) => addStaff(actorId, data, await photoOf(form)),
    { institutionId },
  );
  if (r.ok && "id" in r && r.id) redirect(`/hr/staff/${r.id}`);
  return r;
}

/** Person, Job or Bank on a profile (H3), behind its switch. */
export async function saveStaffAction(
  employmentId: string,
  section: StaffSection,
  form: FormData,
): Promise<ActionResult> {
  if (!Object.hasOwn(staffInputs, section)) return NOT_FOUND; // a crafted section name
  const whose = section === "job" ? employer : employerNow;
  return guarded("hr.manage", staffInputs[section], form, whose(employmentId), async (actorId, data) =>
    saveStaffSection(actorId, employmentId, section, data, section === "person" ? await photoOf(form) : null),
  );
}

export async function saveSalaryAction(employmentId: string, form: FormData): Promise<ActionResult> {
  return guarded("hr.manage", salaryInput, form, employer(employmentId), (actorId, data) =>
    saveSalary(actorId, employmentId, data),
  );
}

export async function saveStaffFilesAction(employmentId: string, part: FilesOf, form: FormData): Promise<ActionResult> {
  if (!Object.hasOwn(FILES_OF, part)) return NOT_FOUND;
  const whose = part === "employment" ? employer : employerNow;
  return guarded("hr.manage", staffFilesInput, form, whose(employmentId), (actorId, data) =>
    saveStaffFiles(actorId, employmentId, part, data),
  );
}

/** The short lists of Setup (H13). */
export async function saveHrListsAction(institutionId: string, form: FormData): Promise<ActionResult> {
  return guarded("hr.manage", hrListsInput, form, async () => institutionId, saveHrLists, { institutionId });
}

/** Login and roles on a profile (H3): whoever gives roles today, each role in an institution they manage. */
export async function saveStaffLoginAction(employmentId: string, form: FormData): Promise<ActionResult> {
  const parsed = staffAccessInput.pick({ grants: true }).safeParse(formToObject(form));
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: "Check the roles." } };
  const user = await requireUser();
  const places = [await employer(employmentId)(), ...parsed.data.grants.map((g) => g.institutionId)];
  if (places.some((institutionId) => !institutionId || !authorize(user, "staff.manage", { institutionId }).ok))
    return NOT_FOUND;
  const r = await saveStaffLogin(user, employmentId, parsed.data.grants);
  if (r.ok) revalidatePath("/hr", "layout");
  return r;
}

/** Invite to a login without a role (H3): HR's to send, and it opens only My page. */
export async function inviteToLoginAction(
  employmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const user = await requireUser();
  return guarded("hr.manage", z.object({}), form, employer(employmentId), () => inviteToLogin(user, employmentId));
}

/** Remove a staff member (H5): the last working day and the reason. Only who gives roles here may keep them in a move. */
export async function removeStaffAction(
  employmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const user = await requireUser();
  return guarded("hr.manage", leavingInput, form, employer(employmentId), async (actorId, data) => {
    const institutionId = (await staffInstitution(employmentId))!;
    const keepsRoles = data.keepsRoles && authorize(user, "staff.manage", { institutionId }).ok;
    return removeStaff(actorId, employmentId, { ...data, keepsRoles });
  });
}

export async function takeBackLeavingAction(
  employmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded("hr.manage", z.object({}), form, employer(employmentId), (actorId) =>
    takeBackLeaving(actorId, employmentId),
  );
}

/** Make active again (H5): a new employment, whose profile opens. */
export async function makeActiveAgainAction(
  employmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded("hr.manage", comeBackInput, form, employer(employmentId), (actorId, data) =>
    makeActiveAgain(actorId, employmentId, data),
  );
  if (r.ok && "id" in r && r.id) redirect(`/hr/staff/${r.id}`);
  return r;
}

/** Once, when HR starts (H13): the Super Admin has checked every line of the list. */
export async function confirmJoinAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const parsed = joinInput.safeParse(formToObject(form));
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: parsed.error.issues[0].message } };
  const user = await requireUser();
  if (!authorize(user, "masters.manage").ok) return NOT_FOUND; // the Super Admin's
  const r = await confirmJoin(user.id, parsed.data);
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

/** A login that still has no staff record after HR's start, linked to its person's (H13). */
export async function linkLoginsAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const parsed = linkInput.safeParse(formToObject(form));
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: parsed.error.issues[0].message } };
  const user = await requireUser();
  if (!authorize(user, "masters.manage").ok) return NOT_FOUND; // the Super Admin's
  const r = await linkLogins(user.id, parsed.data);
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

/** Add leave (H6): HR for anyone, the coordinator and the institution admin where a teacher teaches (the workflow tells them apart). */
export async function addLeaveAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const at = async (d: { at?: string; employmentId: string }) => d.at ?? employerNamed(d);
  return guarded("leave.enter", leaveInput, form, at, (_id, data) => addLeave(user, data));
}

const employerOfLeave = (id: string) => async () => (isId(id) ? leaveInstitution(id) : null);
/** Verify a leave, change that, or take it back (H6). */
export async function verifyLeaveAction(
  id: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded("hr.manage", verifyInput, form, employerOfLeave(id), (actorId, data) =>
    verifyLeave(actorId, id, data),
  );
}

export async function removeLeaveAction(
  id: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded("hr.manage", z.object({}), form, employerOfLeave(id), (actorId) => removeLeave(actorId, id));
}

/** An academic year's holidays (H13). */
export async function saveHolidaysAction(institutionId: string, year: string, form: FormData): Promise<ActionResult> {
  const own = async () => (isId(institutionId) ? institutionId : null);
  return guarded("hr.manage", holidaysInput, form, own, saveHolidays, { institutionId, year });
}

/** Add bonus, Add deduction, Add arrear (H7), in the month that is open. */
export async function addBonusAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded("hr.manage", bonusInput, form, async () => institutionId, addAdjustments, { institutionId });
}
export async function addDeductionAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded("hr.manage", deductionInput, form, async () => institutionId, addAdjustments, { institutionId });
}
export async function addArrearAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded("hr.manage", arrearInput, form, async () => institutionId, addAdjustments, { institutionId });
}
export async function removeAdjustmentAction(
  id: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded(
    "hr.manage",
    z.object({}),
    form,
    async () => (isId(id) ? adjustmentInstitution(id) : null),
    (actorId) => removeAdjustment(actorId, id),
  );
}

/** An advance (H9): the accountant pays it out, the salary takes it back. */
export async function addAdvanceAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded("hr.manage", advanceInput, form, async () => institutionId, addAdvance, { institutionId });
}
export async function removeAdvanceAction(
  id: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded(
    "hr.manage",
    z.object({}),
    form,
    async () => (isId(id) ? advanceInstitution(id) : null),
    (actorId) => removeAdvance(actorId, id),
  );
}

/** H8: the month fixed for good. */
export async function finalizeMonthAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded("hr.manage", finalizeInput, form, async () => institutionId, finalizeMonth, { institutionId });
}
/** H5: the last salary of whoever left. */
export async function finalizeLastAction(
  employmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded("hr.manage", finalizeLastInput, form, employer(employmentId), (actorId, data) =>
    finalizeLast(actorId, employmentId, data),
  );
}
/** The accountant's part of it: the money has left the bank (the owner, 1 Jan 2027). */
export async function markPaidAction(
  runId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded(
    "accounts.use",
    paidInput,
    form,
    async () => (isId(runId) ? runInstitution(runId) : null),
    (actorId, data) => markPaid(actorId, runId, data),
  );
  if (r.ok) {
    revalidatePath("/accounts", "layout");
    const jobs = (await slipLines(runId)).map((lineId) => ({ kind: "salary_slip" as const, lineId }));
    emailAfter(jobs, await requireUser());
  }
  return r;
}
/** The accountant's part of an advance (A6). */
export async function payAdvanceAction(
  id: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const r = await guarded(
    "accounts.use",
    payAdvanceInput,
    form,
    async () => (isId(id) ? advanceInstitution(id) : null),
    (actorId, data) => payAdvance(actorId, id, data),
  );
  if (r.ok) revalidatePath("/accounts", "layout");
  return r;
}

/** H10. Who starts, finishes, sends back and removes an appraisal is HR; who fills it in follows from the person's roles. */
export async function startAppraisalAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  return guarded("hr.manage", startAppraisalInput, form, employerNamed, startAppraisal);
}
const employerOfAppraisal = (id: string) => async () =>
  isId(id) ? ((await appraisalOf(id))?.institutionId ?? null) : null;
export async function fillAppraisalAction(
  id: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const user = await requireUser();
  // a coordinator fills in for the institution the person teaches at, which need not be the one that employs them
  const place = async () => {
    const a = isId(id) ? await appraisalOf(id) : null;
    const at = a && fills(user, a) && [a.institutionId, ...a.held.map((h) => h.institutionId)];
    return (at || []).find((institutionId) => authorize(user, "appraisal.fill", { institutionId }).ok) ?? null;
  };
  return guarded("appraisal.fill", fillAppraisalInput, form, place, (_id, data) => fillAppraisal(user, id, data));
}
export async function sendBackAppraisalAction(
  id: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded("hr.manage", sendBackInput, form, employerOfAppraisal(id), (actorId, data) =>
    sendBackAppraisal(actorId, id, data),
  );
}
export async function finishAppraisalAction(
  id: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded("hr.manage", finishAppraisalInput, form, employerOfAppraisal(id), (actorId, data) =>
    finishAppraisal(actorId, id, data),
  );
}
export async function removeAppraisalAction(
  id: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded("hr.manage", z.object({}), form, employerOfAppraisal(id), (actorId) => removeAppraisal(actorId, id));
}

/** H11: a written warning, and a person's warnings behind the switch of the profile. */
export async function addWarningAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  return guarded("hr.manage", addWarningInput, form, employerNamed, addWarning);
}
export async function saveWarningsAction(employmentId: string, form: FormData): Promise<ActionResult> {
  return guarded("hr.manage", warningsInput, form, employer(employmentId), (actorId, data) =>
    saveWarnings(actorId, employmentId, data),
  );
}
