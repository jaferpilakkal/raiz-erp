"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type Action, type AuthUser } from "@/lib/authz";
import { refreshDashboards } from "@/lib/portals/refresh";
import { formToObject } from "@/lib/validators/masters";
import { addTeacherInput, takeOffListInput, teacherLeaveInput } from "@/lib/validators/teachers";
import type { StaffResult } from "@/lib/workflows/staff-rules";
import { addTeacherLeave } from "@/lib/workflows/teachers/leave";
import { addTeacher, takeOffList } from "@/lib/workflows/teachers/list";
import type { ActionResult } from "./auth";

// Unknown, malformed and out-of-scope ids get the same answer, so a crafted id tells the caller nothing.
const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This person is not available to you." },
};

/** validate → authorize at the institution → one workflow → typed result (ADR-003). */
async function guarded<S extends z.ZodType<{ institutionId: string }>>(
  schema: S,
  input: unknown,
  workflow: (actor: AuthUser, data: z.output<S>) => Promise<StaffResult>,
  also: Action[] = [],
): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue.code === "invalid_format" && issue.path[0] === "institutionId") return NOT_FOUND;
    return { ok: false, error: { code: "invalid", message: issue.message } };
  }
  const user = await requireUser();
  const at = { institutionId: parsed.data.institutionId };
  if (!["teachers.manage" as const, ...also].every((action) => authorize(user, action, at).ok)) return NOT_FOUND;
  const result = await workflow(user, parsed.data);
  if (result.ok) {
    revalidatePath("/teachers", "layout");
    revalidatePath("/divisions");
    refreshDashboards();
  }
  return result;
}

export async function addTeacherAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded(addTeacherInput, { ...formToObject(form), institutionId }, addTeacher);
}

export async function takeOffListAction(institutionId: string, staffId: string): Promise<ActionResult> {
  return guarded(takeOffListInput, { institutionId, staffId }, takeOffList);
}

/** Add leave (T4, and T3's link): the leave and, for a long leave of a class teacher, who acts, in one save. */
export async function addTeacherLeaveAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const input = { ...formToObject(form), institutionId };
  const r = await guarded(teacherLeaveInput, input, addTeacherLeave, ["leave.enter"]);
  if (r.ok) revalidatePath("/hr/leave"); // HR verifies it there
  return r;
}
