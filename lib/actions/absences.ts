"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { classAccess } from "@/lib/db/teachers/classes";
import { classStudent } from "@/lib/db/teachers/student";
import { emailAfter } from "@/lib/email/after";
import { refreshDashboards } from "@/lib/portals/refresh";
import { formToObject } from "@/lib/validators/masters";
import { recordAbsenceInput, removeAbsencesInput, studentInClassInput } from "@/lib/validators/teachers";
import { recordAbsence, removeAbsences } from "@/lib/workflows/teachers/absences";
import { recordUnlock } from "@/lib/workflows/unlock";
import type { ActionResult } from "./auth";

const NO_STUDENT: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This student is not available to you." },
};

/** validate → the class is the actor's today, as its teacher or covering it → one workflow → typed result. */
async function guarded<S extends z.ZodType<{ divisionId: string }>>(
  schema: S,
  input: unknown,
  workflow: (actor: AuthUser, data: z.output<S>) => Promise<ActionResult>,
): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue.code === "invalid_format" && ["divisionId", "enrolmentId"].includes(String(issue.path[0])))
      return NO_STUDENT;
    return { ok: false, error: { code: "invalid", message: issue.message } };
  }
  const user = await requireUser();
  const access = await classAccess(user, parsed.data.divisionId, today());
  if (!access || !authorize(user, access.as === "teacher" ? "class.teach" : "class.cover", access).ok)
    return NO_STUDENT;
  return workflow(user, parsed.data);
}

/** A save that happened: the class's pages and the figures built on them show it. */
function shown() {
  revalidatePath("/class", "layout");
  refreshDashboards();
}

export async function recordAbsenceAction(
  divisionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const input = { ...formToObject(form), divisionId, enrolmentIds: form.getAll("enrolmentIds") };
  return guarded(recordAbsenceInput, input, async (actor, data) => {
    const r = await recordAbsence(actor, data);
    if (!r.ok) return r;
    emailAfter(r.mail, { id: actor.id });
    shown();
    return { ok: true };
  });
}

export async function removeAbsencesAction(
  divisionId: string,
  enrolmentId: string,
  form: FormData,
): Promise<ActionResult> {
  const input = { ...formToObject(form), divisionId, enrolmentId };
  return guarded(removeAbsencesInput, input, async (actor, data) => {
    const r = await removeAbsences(actor, data);
    if (r.ok) shown();
    return r;
  });
}

/** The switch on a student's absences: the right its Save checks. */
export async function unlockAbsencesAction(divisionId: string, enrolmentId: string): Promise<ActionResult> {
  return guarded(studentInClassInput, { divisionId, enrolmentId }, async (actor) =>
    (await classStudent(divisionId, enrolmentId))
      ? recordUnlock(actor.id, { record: "enrolment", recordId: enrolmentId, section: "absences" })
      : NO_STUDENT,
  );
}
