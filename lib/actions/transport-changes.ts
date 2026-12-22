"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type AuthUser } from "@/lib/authz";
import { enrolmentScope } from "@/lib/db/students";
import { formToObject } from "@/lib/validators/masters";
import { addInput, changeAreaInput, skipInput, stopInput } from "@/lib/validators/transport-changes";
import type { BooksResult } from "@/lib/workflows/books/run";
import { addToTransport, changeArea, skipMonths, stopTransport } from "@/lib/workflows/transport/changes";
import type { ActionResult } from "./auth";

const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This student is not available to you." },
};

/** Validates, checks that the user keeps transport at the child's institution, then runs the one workflow. */
async function change<I extends { enrolmentId: string }>(
  schema: z.ZodType<I>,
  workflow: (actor: AuthUser, input: I) => Promise<BooksResult>,
  enrolmentId: string,
  form: FormData,
): Promise<ActionResult> {
  const parsed = schema.safeParse({ ...formToObject(form), enrolmentId });
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return issue.path[0] === "enrolmentId"
      ? NOT_FOUND
      : { ok: false, error: { code: "invalid", message: issue.message } };
  }
  const user = await requireUser();
  const scope = await enrolmentScope(parsed.data.enrolmentId);
  if (!scope || !authorize(user, "transport.manage", { institutionId: scope.institutionId }).ok) return NOT_FOUND;
  const result = await workflow(user, parsed.data);
  // a full trip or a moved figure: the page reads its seats and fees again
  if (result.ok || result.error.code === "full" || result.error.code === "fees_moved")
    revalidatePath("/transport", "layout");
  if (result.ok) {
    revalidatePath("/fee-collection", "layout");
    revalidatePath("/students", "layout");
  }
  return result;
}

export async function changeAreaAction(enrolmentId: string, _prev: ActionResult | undefined, form: FormData) {
  return change(changeAreaInput, changeArea, enrolmentId, form);
}

export async function stopTransportAction(enrolmentId: string, _prev: ActionResult | undefined, form: FormData) {
  return change(stopInput, stopTransport, enrolmentId, form);
}

/** Months behind the switch (R3). */
export async function skipMonthsAction(enrolmentId: string, form: FormData) {
  return change(skipInput, skipMonths, enrolmentId, form);
}

export async function addToTransportAction(enrolmentId: string, _prev: ActionResult | undefined, form: FormData) {
  return change(addInput, addToTransport, enrolmentId, form);
}
