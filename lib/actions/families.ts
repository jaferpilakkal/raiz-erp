"use server";

// Families, for the office (P11): validate, authorize at an institution that holds the family or child, one workflow.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { visibleInstitutions } from "@/lib/auth/profile";
import { authorize, type AuthUser } from "@/lib/authz";
import { changeOf, childrenOf, holdersOf } from "@/lib/db/families";
import { emailAfter } from "@/lib/email/after";
import { emailOn } from "@/lib/email/mailer";
import { addChildInput, answerChangeInput, declineChangeInput, loginInput } from "@/lib/validators/families";
import { formToObject } from "@/lib/validators/masters";
import { queueInvitations } from "@/lib/workflows/family/invitations";
import { addChild, NO_FAMILY, saveLoginEmail, sendInvitation, type OfficeResult } from "@/lib/workflows/family/office";
import { answerRequest, declineRequest } from "@/lib/workflows/family/requests";
import type { ActionResult } from "./auth";

const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This request is not available to you." },
};

const invalid = (error: z.ZodError): ActionResult => ({
  ok: false,
  error: {
    code: "invalid",
    message: error.issues[0]!.message,
    fields: Object.fromEntries(error.issues.map((i) => [i.path.join("."), i.message])),
  },
});

/** A save of the family's record; its invitation goes once the save is in. */
async function onFamily<S extends z.ZodType>(
  familyId: string,
  schema: S,
  input: unknown,
  save: (user: AuthUser, data: z.output<S>) => Promise<OfficeResult>,
): Promise<ActionResult> {
  const id = z.uuid().safeParse(familyId);
  if (!id.success) return NO_FAMILY;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const user = await requireUser();
  const [institutionId] = await holdersOf(user, await childrenOf(id.data));
  if (!institutionId || !authorize(user, "family.manage", { institutionId }).ok) return NO_FAMILY;
  const result = await save(user, parsed.data);
  if (!result.ok) return result;
  if (result.invite) emailAfter(result.invite, user);
  revalidatePath("/families", "layout");
  revalidatePath("/students", "layout");
  return { ok: true };
}

/** The login email, behind the switch. */
export async function saveLoginAction(familyId: string, form: FormData): Promise<ActionResult> {
  return onFamily(familyId, loginInput, formToObject(form), (user, data) =>
    saveLoginEmail(user, { familyId, ...data }),
  );
}

export async function sendInvitationAction(familyId: string): Promise<ActionResult> {
  const r = await onFamily(familyId, z.unknown(), null, (user) => sendInvitation(user, familyId));
  return r.ok ? { ok: true, message: "The invitation is on its way." } : r;
}

export async function addChildAction(familyId: string, _prev: ActionResult | undefined, form: FormData) {
  const r = await onFamily(familyId, addChildInput, formToObject(form), (user, data) =>
    addChild(user, { familyId, ...data }),
  );
  return r.ok ? { ok: true as const, message: "The child is in this family now." } : r;
}

export async function inviteAllAction(): Promise<ActionResult> {
  const user = await requireUser();
  const institutions = await visibleInstitutions(user, "family.manage");
  if (!institutions.some((i) => authorize(user, "family.manage", { institutionId: i.id }).ok))
    return { ok: false, error: { code: "forbidden", message: "You cannot invite families." } };
  if (!emailOn())
    return {
      ok: false,
      error: { code: "email_off", message: "Email is not set up yet, so no invitation can be sent." },
    };
  const n = await queueInvitations(user);
  revalidatePath("/families", "layout");
  return {
    ok: true,
    message: n === 1 ? "1 invitation is waiting to go out." : `${n} invitations are waiting to go out.`,
  };
}

/** The user, when an institution of theirs holds what the request is about: the family, or the child for health. */
async function answerer(requestId: string): Promise<AuthUser | null> {
  const user = await requireUser();
  const r = await changeOf(requestId);
  if (!r) return null;
  const [institutionId] = await holdersOf(user, r.studentId ? [r.studentId] : await childrenOf(r.familyId));
  return institutionId && authorize(user, "family.manage", { institutionId }).ok ? user : null;
}

function answered(user: AuthUser, requestId: string, institutionId: string) {
  emailAfter({ kind: "family_answered", requestId, institutionId }, user);
  revalidatePath("/families", "layout");
  revalidatePath("/students", "layout");
}

/** "Save and answer" (P11): an ordinary workflow button. */
export async function answerChangeAction(
  requestId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const parsed = answerChangeInput.safeParse({ ...formToObject(form), requestId });
  if (!parsed.success) return parsed.error.issues[0]!.path[0] === "requestId" ? NOT_FOUND : invalid(parsed.error);
  const user = await answerer(parsed.data.requestId);
  if (!user) return NOT_FOUND;
  const result = await answerRequest(user, parsed.data);
  if (!result.ok) return result;
  answered(user, parsed.data.requestId, result.institutionId);
  return { ok: true, message: "Saved and answered." };
}

export async function declineChangeAction(
  requestId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const parsed = declineChangeInput.safeParse({ ...formToObject(form), requestId });
  if (!parsed.success) return parsed.error.issues[0]!.path[0] === "requestId" ? NOT_FOUND : invalid(parsed.error);
  const user = await answerer(parsed.data.requestId);
  if (!user) return NOT_FOUND;
  const result = await declineRequest(user, parsed.data);
  if (!result.ok) return result;
  answered(user, parsed.data.requestId, result.institutionId);
  return { ok: true, message: "Declined." };
}
