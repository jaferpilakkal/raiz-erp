"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type Action } from "@/lib/authz";
import {
  copyFeesInput,
  feeTableInput,
  formToObject,
  gradesInput,
  institutionInput,
  newFeeTypeInput,
  programsInput,
  staffAccessInput,
  transportInput,
  yearsInput,
} from "@/lib/validators/masters";
import {
  addFeeType,
  copyFees,
  saveAcademicYears,
  saveFeeTable,
  saveGrades,
  saveInstitution,
  savePrograms,
  saveStaffAccess,
  saveTransport,
  type MasterResult,
} from "@/lib/workflows/masters";
import type { ActionResult } from "./auth";

const DB_ERRORS: Record<string, [string, string]> = {
  "23505": ["duplicate", "That name or code is already used."],
  "23503": ["in_use", "It is still used by fees or records, so it cannot be removed."],
};

/** validate → authorize → one workflow → typed result; refreshes every page on success. */
async function guarded<S extends z.ZodType>(
  action: Action,
  schema: S,
  input: unknown,
  workflow: (actorId: string, data: z.output<S>) => Promise<MasterResult>,
): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: parsed.error.issues[0].message } };
  const user = await requireUser();
  const auth = authorize(user, action);
  if (!auth.ok)
    return { ok: false, error: { code: auth.error.code, message: "Only the super admin can change this." } };
  try {
    const result = await workflow(user.id, parsed.data);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (e) {
    const err = e as { code?: string; cause?: { code?: string } };
    const known = DB_ERRORS[err.code ?? err.cause?.code ?? ""];
    if (known) return { ok: false, error: { code: known[0], message: known[1] } };
    throw e;
  }
}

export async function saveFeeTableAction(institutionId: string, academicYearId: string, form: FormData) {
  return guarded(
    "masters.manage",
    feeTableInput,
    { ...formToObject(form), institutionId, academicYearId },
    saveFeeTable,
  );
}

export async function addFeeTypeAction(institutionId: string, academicYearId: string, form: FormData) {
  return guarded(
    "masters.manage",
    newFeeTypeInput,
    { ...formToObject(form), institutionId, academicYearId },
    addFeeType,
  );
}

export async function saveTransportAction(institutionId: string, academicYearId: string, form: FormData) {
  return guarded(
    "masters.manage",
    transportInput,
    { ...formToObject(form), institutionId, academicYearId },
    saveTransport,
  );
}

export async function copyFeesAction(
  toInstitutionId: string,
  academicYearId: string,
  _prev: ActionResult | undefined,
  form: FormData,
) {
  return guarded("masters.manage", copyFeesInput, { ...formToObject(form), toInstitutionId, academicYearId }, copyFees);
}

export async function saveInstitutionAction(id: string | undefined, form: FormData) {
  return guarded("masters.manage", institutionInput, { ...formToObject(form), id }, saveInstitution);
}

export async function saveProgramsAction(form: FormData) {
  return guarded("masters.manage", programsInput, formToObject(form), savePrograms);
}

export async function saveGradesAction(programId: string, form: FormData) {
  return guarded("masters.manage", gradesInput, { ...formToObject(form), programId }, saveGrades);
}

export async function saveYearsAction(form: FormData) {
  return guarded("masters.manage", yearsInput, formToObject(form), saveAcademicYears);
}

export async function saveStaffAccessAction(userId: string, form: FormData) {
  return guarded("staffAccess.manage", staffAccessInput, { ...formToObject(form), userId }, saveStaffAccess);
}
