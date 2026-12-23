"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, may, type Action } from "@/lib/authz";
import {
  areasInput,
  copyFeesInput,
  copyYearFeesInput,
  feeTableInput,
  formToObject,
  institutionInput,
  feeTypesInput,
  nextGradeInput,
  programsInput,
  receiptSettingsInput,
  staffAccessInput,
  staffMembersInput,
  transportInput,
  yearsInput,
} from "@/lib/validators/masters";
import {
  saveFeeTypes,
  copyFees,
  copyYearFees,
  saveAcademicYears,
  saveAreas,
  saveFeeTable,
  saveInstitution,
  saveNextGrades,
  savePrograms,
  saveReceiptSettings,
  saveStaffAccess,
  saveStaffMembers,
  saveTransport,
  type MasterResult,
} from "@/lib/workflows/masters";
import type { ActionResult } from "./auth";

const DB_ERRORS: Record<string, [string, string]> = {
  "23505": ["duplicate", "That name or code is already used."],
  "23503": ["in_use", "It is still used by fees or records, so it cannot be removed."],
  // the years' own overlap is refused in the workflow, with their names; this is the children's (s1_years)
  "23P01": ["overlap", "With these dates a child would be in two years at once. Check the first and last days."],
  "40001": ["busy", "Someone else saved at the same moment. Try again."],
  "40P01": ["busy", "Someone else saved at the same moment. Try again."],
};

/** validate → authorize → one workflow → typed result; refreshes every page on success. */
async function guarded<S extends z.ZodType>(
  action: Action,
  schema: S,
  input: unknown,
  workflow: (actorId: string, data: z.output<S>) => Promise<MasterResult>,
  /** The institutions the save writes or reads (roles plan, task 5): the action must be allowed in each one. */
  institutionsOf?: (data: z.output<S>) => string[],
): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: parsed.error.issues[0].message } };
  const user = await requireUser();
  const scopes = institutionsOf ? institutionsOf(parsed.data) : [undefined];
  for (const institutionId of scopes) {
    const auth = authorize(user, action, institutionId ? { institutionId } : undefined);
    if (!auth.ok) return { ok: false, error: { code: auth.error.code, message: "You cannot change this." } };
  }
  try {
    const result = await workflow(user.id, parsed.data);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (e) {
    return dbError(e);
  }
}

/** A known database refusal as a typed result; anything else is thrown on. */
function dbError(e: unknown): ActionResult {
  const err = e as { code?: string; cause?: { code?: string } };
  const known = DB_ERRORS[err.code ?? err.cause?.code ?? ""];
  if (known) return { ok: false, error: { code: known[0], message: known[1] } };
  throw e;
}

export async function saveFeeTableAction(institutionId: string, academicYearId: string, form: FormData) {
  return guarded(
    "institution.settings",
    feeTableInput,
    { ...formToObject(form), institutionId, academicYearId },
    saveFeeTable,
    (d) => [d.institutionId],
  );
}

export async function saveFeeTypesAction(institutionId: string, academicYearId: string, form: FormData) {
  // a fee type's "In use" is the super admin's (stage 5, decision 9); its months and term stay the institution's
  const switching = form instanceof FormData && [...form.keys()].some((k) => k.startsWith("on."));
  return guarded(
    switching ? "masters.manage" : "institution.settings",
    feeTypesInput,
    { ...formToObject(form), institutionId, academicYearId },
    saveFeeTypes,
    (d) => [d.institutionId],
  );
}

export async function saveTransportAction(institutionId: string, academicYearId: string, form: FormData) {
  return guarded(
    "institution.settings",
    transportInput,
    { ...formToObject(form), institutionId, academicYearId },
    saveTransport,
    (d) => [d.institutionId],
  );
}

export async function copyFeesAction(
  toInstitutionId: string,
  academicYearId: string,
  _prev: ActionResult | undefined,
  form: FormData,
) {
  // the destination is written and the source read: the user needs the fee structure of both
  return guarded(
    "institution.settings",
    copyFeesInput,
    { ...formToObject(form), toInstitutionId, academicYearId },
    copyFees,
    (d) => [d.toInstitutionId, d.fromInstitutionId],
  );
}

export async function copyYearFeesAction(institutionId: string) {
  // Super Admin only (Y1): unlike the copy from another institution, which an institution admin may run
  return guarded("masters.manage", copyYearFeesInput, { institutionId }, copyYearFees);
}

const fileOf = (form: FormData, name: string) => {
  const f = form instanceof FormData ? form.get(name) : null;
  return f instanceof File && f.size > 0 ? f : null;
};
const bytes = async (f: File | null) => (f ? Buffer.from(await f.arrayBuffer()) : null);

export async function saveInstitutionAction(id: string | undefined, form: FormData) {
  const [logo, letterhead] = [fileOf(form, "logo"), fileOf(form, "letterhead")];
  // the files are read only once the caller is authorized (guarded runs the workflow last)
  return guarded("masters.manage", institutionInput, { ...formToObject(form), id }, async (actorId, data) =>
    saveInstitution(actorId, data, { logo: await bytes(logo), letterhead: await bytes(letterhead) }),
  );
}

export async function saveReceiptSettingsAction(institutionId: string, form: FormData) {
  return guarded(
    "institution.settings",
    receiptSettingsInput,
    { ...formToObject(form), institutionId },
    saveReceiptSettings,
    (d) => [d.institutionId],
  );
}

export async function saveProgramsAction(institutionId: string, form: FormData) {
  return guarded("masters.manage", programsInput, { ...formToObject(form), institutionId }, savePrograms);
}

export async function saveNextGradesAction(institutionId: string, form: FormData) {
  return guarded("masters.manage", nextGradeInput, { ...formToObject(form), institutionId }, saveNextGrades);
}

export async function saveAreasAction(institutionId: string, form: FormData) {
  return guarded("masters.manage", areasInput, { ...formToObject(form), institutionId }, saveAreas);
}

export async function saveYearsAction(institutionId: string, form: FormData) {
  return guarded("masters.manage", yearsInput, { ...formToObject(form), institutionId }, saveAcademicYears);
}

export async function saveStaffAccessAction(userId: string, form: FormData): Promise<ActionResult> {
  const parsed = staffAccessInput.safeParse({ ...formToObject(form), userId });
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: parsed.error.issues[0].message } };
  const user = await requireUser();
  // staff.manage in each institution the save gives a role in; the workflow also checks the whole result and the rules
  const scopes = parsed.data.grants.length ? parsed.data.grants.map((g) => g.institutionId) : [undefined];
  if (
    !may(user, "staff.manage") ||
    scopes.some((id) => id && !authorize(user, "staff.manage", { institutionId: id }).ok)
  )
    return { ok: false, error: { code: "forbidden", message: "You cannot change this." } };
  try {
    const result = await saveStaffAccess(user, parsed.data);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (e) {
    return dbError(e);
  }
}

export async function saveStaffMembersAction(institutionId: string, form: FormData) {
  return guarded(
    "institution.settings",
    staffMembersInput,
    { ...formToObject(form), institutionId },
    saveStaffMembers,
    (d) => [d.institutionId],
  );
}
