"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { classAccess } from "@/lib/db/teachers/classes";
import { requestFile } from "@/lib/db/teachers/requests";
import { emailAfter } from "@/lib/email/after";
import { refreshDashboards } from "@/lib/portals/refresh";
import { formToObject } from "@/lib/validators/masters";
import { answerRequestInput } from "@/lib/validators/teachers";
import { answerRequest } from "@/lib/workflows/teachers/requests";
import type { ActionResult } from "./auth";

// Unknown, malformed and out-of-scope ids get the same answer, so a crafted id tells the caller nothing.
const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This request is not available to you." },
};

/** Approve or Reject (T8): the parents are mailed once the answer is saved. */
export async function answerRequestAction(
  requestId: string,
  answer: "approve" | "reject",
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const parsed = answerRequestInput.safeParse({ ...formToObject(form), requestId, answer });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue.path[0] === "requestId") return NOT_FOUND;
    return { ok: false, error: { code: "invalid", message: issue.message } };
  }
  const user = await requireUser();
  // the child's class today and the right in it; the workflow asks again under its lock
  const request = await requestFile(parsed.data.requestId);
  const access = request?.divisionId ? await classAccess(user, request.divisionId, today()) : null;
  if (!access || !authorize(user, access.as === "teacher" ? "class.teach" : "class.cover", access).ok) return NOT_FOUND;
  const result = await answerRequest(user, parsed.data);
  if (result.ok) {
    emailAfter({ kind: "leave_answered", requestId: parsed.data.requestId }, user);
    revalidatePath("/leave-requests");
    revalidatePath("/class", "layout");
    refreshDashboards();
  }
  return result;
}
