"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type Action } from "@/lib/authz";
import { enrolmentScope } from "@/lib/db/students";
import { emailAfter } from "@/lib/email/after";
import { formToObject } from "@/lib/validators/masters";
import {
  leaveInput,
  notComingInput,
  readAnswer,
  remindInput,
  saidSo,
  staysInput,
  windowInput,
} from "@/lib/validators/reregistration";
import { notComing, remindAll, reRegister, saveWindow, setStays } from "@/lib/workflows/reregistration";
import { decideLeaving } from "@/lib/workflows/year-end";
import type { ActionResult } from "./auth";

// Unknown, malformed and out-of-scope ids get the same answer, so a crafted id tells the caller nothing.
const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This is not available to you." },
};

/** validate → authorize against the record's own institution → one workflow → typed result (ADR-003). */
async function guarded<S extends z.ZodType>(
  action: Action,
  schema: S,
  input: unknown,
  institutionOf: (data: z.output<S>) => Promise<string | undefined> | string,
  workflow: (actorId: string, data: z.output<S>) => Promise<ActionResult>,
): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    // a malformed id (only a crafted request sends one) is answered like an unknown one; a day that is none is told
    return issue.path[0] === "enrolmentId" || issue.path[0] === "institutionId"
      ? NOT_FOUND
      : {
          ok: false,
          error: {
            code: "invalid",
            message: issue.message,
            // reversed, so that a field's first message is the one kept
            fields: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]).reverse()),
          },
        };
  }
  const user = await requireUser();
  const institutionId = await institutionOf(parsed.data);
  if (!institutionId || !authorize(user, action, { institutionId }).ok) return NOT_FOUND;
  const result = await workflow(user.id, parsed.data);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Y2: "Stays in the same grade" (with the window's note) or "Moves up". */
export async function setStaysAction(
  enrolmentId: string,
  stays: boolean,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded(
    "rereg.stays",
    staysInput,
    { note: formToObject(form).note, enrolmentId, stays },
    async (d) => (await enrolmentScope(d.enrolmentId))?.institutionId,
    setStays,
  );
}

/** Y1: opens re-registration for the institution's next year, or changes its days. */
export async function saveWindowAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded(
    "rereg.open",
    windowInput,
    { ...formToObject(form), institutionId },
    (d) => d.institutionId,
    saveWindow,
  );
}

/** Y5: "Remind all" of one institution's list. */
export async function remindAllAction(institutionId: string): Promise<ActionResult> {
  return guarded("rereg.manage", remindInput, { institutionId }, (d) => d.institutionId, remindAll);
}

/** "Not coming back" for a parent who calls, with who said so and how (Y5). */
export async function notComingForParentAction(
  enrolmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded(
    "rereg.manage",
    notComingInput.extend({ saidSo }),
    { ...formToObject(form), enrolmentId },
    async (d) => (await enrolmentScope(d.enrolmentId))?.institutionId,
    async (userId, d) => {
      const result = await notComing({ userId, saidSo: d.saidSo }, d);
      return result.ok ? { ok: true, message: "Saved." } : result;
    },
  );
}

/** Y9: "Not coming back" for a child who waits after the year's end. */
export async function decideLeavingAction(
  enrolmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded(
    "yearend.decide",
    leaveInput,
    { ...formToObject(form), enrolmentId },
    async (d) => (await enrolmentScope(d.enrolmentId))?.institutionId,
    async (userId, d) => {
      const result = await decideLeaving(userId, d);
      if (!result.ok) return result;
      if (result.certificate)
        emailAfter({ kind: "leaving_certificate", enrolmentId: result.certificate }, { id: userId });
      return { ok: true, message: "Saved." };
    },
  );
}

/** Y4 for a parent who calls: the office sends the same page, and says who said so and how (Y5). */
export async function reRegisterForParentAction(
  enrolmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const user = await requireUser();
  const scope = z.uuid().safeParse(enrolmentId).success ? await enrolmentScope(enrolmentId) : null;
  if (!scope || !authorize(user, "rereg.manage", { institutionId: scope.institutionId }).ok) return NOT_FOUND;
  const read = readAnswer(form, enrolmentId);
  const who = saidSo.safeParse(form.get("saidSo") ?? undefined);
  if (!read.ok || !who.success) {
    const fields = {
      ...(!read.ok && read.error.fields),
      ...(!who.success && { saidSo: who.error.issues[0]!.message }),
    };
    return { ok: false, error: { code: "invalid", message: "Please check the highlighted fields.", fields } };
  }
  const photo = read.photo && Buffer.from(await read.photo.arrayBuffer());
  const { input, emiratesId } = read;
  const result = await reRegister({ userId: user.id, saidSo: who.data }, input, { photo, emiratesId });
  if (!result.ok) return result;
  revalidatePath("/", "layout");
  return { ok: true, message: "Sent for approval." };
}
