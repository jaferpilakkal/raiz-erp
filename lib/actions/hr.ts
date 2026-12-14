"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type Action } from "@/lib/authz";
import { staffInstitution } from "@/lib/db/hr/scope";
import { addStaffInput, hrListsInput, salaryInput, staffFilesInput, staffInputs, type StaffSection } from "@/lib/validators/hr"; // prettier-ignore
import { formToObject } from "@/lib/validators/masters";
import type { BooksResult } from "@/lib/workflows/books/run";
import { saveHrLists } from "@/lib/workflows/hr/lists";
import { addStaff, saveSalary, saveStaffFiles, saveStaffSection } from "@/lib/workflows/hr/staff";
import type { ActionResult } from "./auth";

// Unknown, malformed and out-of-scope ids get the same answer, so a crafted id tells the caller nothing.
type Refused = Extract<ActionResult, { ok: false }>;
const NOT_FOUND: Refused = { ok: false, error: { code: "not_found", message: "This is not available to you." } };

/** validate → authorize in `institution` → one workflow → typed result. */
async function guarded<S extends z.ZodType, R extends BooksResult>(
  action: Action,
  schema: S,
  form: FormData,
  institution: () => Promise<string | null>,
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
  const institutionId = await institution();
  if (!institutionId || !authorize(user, action, { institutionId }).ok) return NOT_FOUND;
  const r = await workflow(user.id, parsed.data);
  if (r.ok) revalidatePath("/hr", "layout");
  return r;
}

const isId = (v: string) => z.uuid().safeParse(v).success;
const employer = (staffId: string) => async () => (isId(staffId) ? staffInstitution(staffId) : null);

/** The photo of a form, read only once its sender may save it; its bytes are checked by the workflow. */
async function photoOf(form: FormData): Promise<Buffer | null> {
  const file = form instanceof FormData ? form.get("photo") : null;
  return file instanceof File && file.size ? Buffer.from(await file.arrayBuffer()) : null;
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
export async function saveStaffAction(staffId: string, section: StaffSection, form: FormData): Promise<ActionResult> {
  if (!Object.hasOwn(staffInputs, section)) return NOT_FOUND; // a crafted section name
  return guarded("hr.manage", staffInputs[section], form, employer(staffId), async (actorId, data) =>
    saveStaffSection(actorId, staffId, section, data, section === "person" ? await photoOf(form) : null),
  );
}

export async function saveSalaryAction(staffId: string, form: FormData): Promise<ActionResult> {
  return guarded("hr.manage", salaryInput, form, employer(staffId), (actorId, data) =>
    saveSalary(actorId, staffId, data),
  );
}

export async function saveStaffFilesAction(staffId: string, form: FormData): Promise<ActionResult> {
  return guarded("hr.manage", staffFilesInput, form, employer(staffId), (actorId, data) =>
    saveStaffFiles(actorId, staffId, data),
  );
}

/** The short lists of Setup (H13). */
export async function saveHrListsAction(institutionId: string, form: FormData): Promise<ActionResult> {
  return guarded("hr.manage", hrListsInput, form, async () => institutionId, saveHrLists, { institutionId });
}
