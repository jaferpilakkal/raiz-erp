"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { authorize, type AuthUser } from "@/lib/authz";
import { requestInstitution } from "@/lib/db/transport/requests";
import { emailAfter } from "@/lib/email/after";
import { formToObject } from "@/lib/validators/masters";
import { acceptRequestInput, declineRequestInput } from "@/lib/validators/transport-requests";
import { acceptRequest, declineRequest } from "@/lib/workflows/transport/requests";
import type { ActionResult } from "./auth";

// Unknown, malformed and out-of-scope ids get the same answer, so a crafted id tells the caller nothing.
const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This request is not available to you." },
};

/** The user, when the request is one of an institution whose transport they keep. */
async function keeper(requestId: string): Promise<AuthUser | null> {
  const user = await requireUser();
  const institutionId = await requestInstitution(requestId);
  return institutionId && authorize(user, "transport.manage", { institutionId }).ok ? user : null;
}

const invalid = (issue: { path: PropertyKey[]; message: string }): ActionResult =>
  issue.path[0] === "requestId" ? NOT_FOUND : { ok: false, error: { code: "invalid", message: issue.message } };

/** Accept (R8): the parents are mailed once the change is saved. */
export async function acceptRequestAction(
  requestId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const parsed = acceptRequestInput.safeParse({ ...formToObject(form), requestId });
  if (!parsed.success) return invalid(parsed.error.issues[0]!);
  const user = await keeper(parsed.data.requestId);
  if (!user) return NOT_FOUND;
  const result = await acceptRequest(user, parsed.data);
  // a full trip or a moved figure: the window reads its seats and fees again
  if (result.ok || result.error.code === "full" || result.error.code === "fees_moved")
    revalidatePath("/transport", "layout");
  if (!result.ok) return result;
  emailAfter({ kind: "transport_answered", requestId: parsed.data.requestId, months: result.months }, user);
  revalidatePath("/fee-collection", "layout");
  revalidatePath("/students", "layout");
  return { ok: true };
}

export async function declineRequestAction(
  requestId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const parsed = declineRequestInput.safeParse({ ...formToObject(form), requestId });
  if (!parsed.success) return invalid(parsed.error.issues[0]!);
  const user = await keeper(parsed.data.requestId);
  if (!user) return NOT_FOUND;
  const result = await declineRequest(user, parsed.data);
  if (result.ok) {
    emailAfter({ kind: "transport_answered", requestId: parsed.data.requestId }, user);
    revalidatePath("/transport", "layout");
  }
  return result;
}
