"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type Action } from "@/lib/authz";
import { enrolmentInstitution } from "@/lib/db/students";
import { formToObject } from "@/lib/validators/masters";
import { changeStatusInput } from "@/lib/validators/students";
import { changeStatus } from "@/lib/workflows/students";
import type { ActionResult } from "./auth";

// Unknown, malformed and out-of-scope ids get the same answer, so a crafted id tells the caller nothing.
const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This student is not available to you." },
};

function invalid(error: z.ZodError): ActionResult {
  const fields: Record<string, string> = {};
  for (const i of error.issues) fields[i.path.join(".")] ??= i.message;
  const message = error.issues.length === 1 ? error.issues[0].message : "Please check the highlighted fields.";
  return { ok: false, error: { code: "invalid", message, fields } };
}

/** validate → authorize against the enrolment's own institution → one workflow → typed result (ADR-003). */
async function guarded<S extends z.ZodType<{ id: string }>>(
  action: Action,
  schema: S,
  input: Record<string, unknown>,
  workflow: (actorId: string, data: z.output<S>) => Promise<ActionResult>,
): Promise<ActionResult> {
  if (!z.uuid().safeParse(input.id).success) return NOT_FOUND;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const user = await requireUser();
  const institutionId = await enrolmentInstitution(parsed.data.id);
  if (!institutionId || !authorize(user, action, { institutionId }).ok) return NOT_FOUND;
  const result = await workflow(user.id, parsed.data);
  if (result.ok) for (const p of ["/students", "/dashboard", "/submissions", "/divisions"]) revalidatePath(p);
  return result;
}

/** "Update status" (screen 12): a normal action, not behind the switch (requirements §5). */
export async function changeStatusAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  return guarded("enrolment.changeStatus", changeStatusInput, formToObject(form), changeStatus);
}
