"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type Action } from "@/lib/authz";
import { enrolmentScope } from "@/lib/db/students";
import { emailAfter } from "@/lib/email/after";
import { formatYears } from "@/lib/format";
import { documentsSave } from "@/lib/validators/documents";
import { formToObject } from "@/lib/validators/masters";
import { changeStatusInput, moveDivisionInput, recordInputs, type RecordSection } from "@/lib/validators/students";
import { moveStudent } from "@/lib/workflows/divisions";
import { changeStatus, saveStudentDocuments, saveStudentPhoto, saveStudentSection } from "@/lib/workflows/students";
import type { ActionResult } from "./auth";
import { refreshDashboards } from "@/lib/portals/refresh";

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

type Scope = { institutionId: string; studentId: string };

/** validate → authorize against the enrolment's own institution → one workflow → typed result (ADR-003). */
async function guarded<S extends z.ZodType>(
  action: Action,
  id: unknown,
  schema: S,
  input: unknown,
  workflow: (actorId: string, id: string, data: z.output<S>, scope: Scope) => Promise<ActionResult>,
): Promise<ActionResult> {
  const enrolmentId = z.uuid().safeParse(id);
  if (!enrolmentId.success) return NOT_FOUND;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const user = await requireUser();
  const scope = await enrolmentScope(enrolmentId.data);
  if (!scope || !authorize(user, action, { institutionId: scope.institutionId }).ok) return NOT_FOUND;
  const result = await workflow(user.id, enrolmentId.data, parsed.data, scope);
  if (result.ok) {
    for (const p of ["/students", "/submissions", "/divisions"]) revalidatePath(p);
    refreshDashboards();
  }
  return result;
}

/** "Update status" (screen 12): a normal action, not behind the switch (requirements §5). */
export async function changeStatusAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const input = formToObject(form);
  return guarded("enrolment.changeStatus", input.id, changeStatusInput, input, async (actorId, _id, data) => {
    const r = await changeStatus(actorId, data);
    if (!r.ok) return r;
    // goes only to a family that owes nothing (Q42 B); the daily run mails the others once they have paid
    if (r.certificate) emailAfter({ kind: "leaving_certificate", enrolmentId: r.certificate }, { id: actorId });
    const years = r.alsoWithdrawn;
    if (!years) return { ok: true, message: "Status updated." };
    const places = years.length > 1 ? "places for" : "place for";
    const were = years.length > 1 ? "were" : "was";
    return { ok: true, message: `Status updated. The ${places} ${formatYears(years)} ${were} withdrawn too.` };
  });
}

/** A section of the student record saved behind the switch. */
export async function saveRecordAction(enrolmentId: string, section: RecordSection, form: FormData) {
  if (!Object.hasOwn(recordInputs, section)) return NOT_FOUND; // a crafted section name
  return guarded(
    section === "health" ? "student.health" : "student.unlock.details",
    enrolmentId,
    recordInputs[section],
    formToObject(form),
    (actorId, id, data) => saveStudentSection(actorId, id, section, data),
  );
}

/** The Division section of the record: placing a student is the coordinator's step, as allocation is (ADR-022). */
export async function moveDivisionAction(enrolmentId: string, form: FormData): Promise<ActionResult> {
  return guarded(
    "enrolment.allocate",
    enrolmentId,
    moveDivisionInput,
    formToObject(form),
    async (actorId, id, data) => {
      const r = await moveStudent(actorId, id, data);
      return r.ok ? { ok: true, message: r.warning } : r;
    },
  );
}

/** The photo field of the record: authorized before a byte is read or stored (the M8 hand-over). */
export async function savePhotoAction(enrolmentId: string, form: FormData): Promise<ActionResult> {
  return guarded("student.unlock.details", enrolmentId, z.unknown(), null, async (actorId, _id, _data, scope) => {
    const file = form instanceof FormData ? form.get("photo") : null;
    if (!(file instanceof File) || !file.size)
      return { ok: false, error: { code: "invalid", message: "Choose a photo", fields: { photo: "Choose a photo" } } };
    return saveStudentPhoto(actorId, scope, Buffer.from(await file.arrayBuffer()));
  });
}

/** The student's documents behind the switch (screen 12): the staged files' tokens, joined and stored by the workflow. */
export async function saveDocumentsAction(enrolmentId: string, form: FormData): Promise<ActionResult> {
  return guarded(
    "student.unlock.details",
    enrolmentId,
    z.strictObject({ doc: documentsSave }),
    formToObject(form),
    (actorId, _id, { doc }, scope) => saveStudentDocuments(actorId, scope, doc),
  );
}
