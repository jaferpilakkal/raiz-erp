"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type Action } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { yearsOf } from "@/lib/db/years";
import { divisionInstitution, toldOfClass } from "@/lib/db/divisions";
import { emailAfter } from "@/lib/email/after";
import { formToObject } from "@/lib/validators/masters";
import { allocateInput, divisionInput, newDivisionInput, removeDivisionInput } from "@/lib/validators/divisions";
import { allocateDivision, createDivision, removeDivision, saveDivision } from "@/lib/workflows/divisions";
import { pgError } from "@/lib/workflows/form";
import type { ActionResult } from "./auth";
import { refreshDashboards } from "@/lib/portals/refresh";
import { openingYear } from "@/lib/years";

// Unknown, malformed and out-of-scope ids get the same answer, so a crafted id tells the caller nothing.
const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This division is not available to you." },
};

/** validate → authorize against the division's own institution → one workflow → typed result (ADR-003). */
async function guarded<S extends z.ZodType>(
  action: Action,
  schema: S,
  input: unknown,
  institutionOf: (data: z.output<S>) => Promise<string | null> | string,
  workflow: (actorId: string, data: z.output<S>) => Promise<ActionResult>,
): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    // a malformed id (only a crafted request sends one) is answered like an unknown one
    return issue.code === "invalid_format"
      ? NOT_FOUND
      : { ok: false, error: { code: "invalid", message: issue.message } };
  }
  const user = await requireUser();
  const institutionId = await institutionOf(parsed.data);
  if (!institutionId || !authorize(user, action, { institutionId }).ok) return NOT_FOUND;
  let result: ActionResult;
  try {
    result = await workflow(user.id, parsed.data);
  } catch (e) {
    // two people naming two divisions alike at once: the unique index answers the second, at its name field
    if (pgError(e).code !== "23505") throw e;
    const message = "That division already exists. Reload the page.";
    result = { ok: false, error: { code: "duplicate", message, fields: { name: message } } };
  }
  if (result.ok) {
    revalidatePath("/divisions");
    revalidatePath("/allocate");
    refreshDashboards();
    revalidatePath("/submissions");
  }
  return result;
}

/** "+ New division" for the grade picked on screen 8, in the school year picked there or else the current one. */
export async function createDivisionAction(
  institutionId: string,
  gradeId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return guarded(
    "division.manage",
    newDivisionInput.partial({ academicYearId: true }),
    { ...formToObject(form), institutionId, gradeId },
    (d) => d.institutionId,
    async (actorId, data) => {
      const years = await yearsOf([institutionId]);
      const year = data.academicYearId ? years.find((y) => y.id === data.academicYearId) : openingYear(years, today());
      return year
        ? createDivision(actorId, { ...data, academicYearId: year.id })
        : { ok: false, error: { code: "no_year", message: "This institution has no academic year yet." } };
    },
  );
}

export async function saveDivisionAction(id: string, form: FormData): Promise<ActionResult> {
  return guarded(
    "division.manage",
    divisionInput,
    { ...formToObject(form), id },
    (d) => divisionInstitution(d.id),
    saveDivision,
  );
}

/** "Remove division": a workflow button with a confirm, for whoever may create divisions (the owner, 8 Dec 2026). */
export async function removeDivisionAction(id: string): Promise<ActionResult> {
  return guarded("division.manage", removeDivisionInput, { id }, (d) => divisionInstitution(d.id), removeDivision);
}

/**
 * Every allocated student's parents are told the grade and division (the owner, 8 Dec 2026), but for next year's class of
 * a child at Raiz this year (`toldOfClass`): all were allocated, or none.
 */
const allocated = async (enrolmentIds: string[], actorId: string) =>
  emailAfter(
    (await toldOfClass(enrolmentIds)).map((enrolmentId) => ({ kind: "allocated" as const, enrolmentId })),
    { id: actorId },
  );

/** "Move selected to … Allocate": the warning (over capacity) is part of the success message. */
export async function allocateAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  return guarded(
    "enrolment.allocate",
    allocateInput,
    formToObject(form),
    (d) => divisionInstitution(d.divisionId),
    async (actorId, data) => {
      const r = await allocateDivision(actorId, data);
      if (r.ok) await allocated(data.enrolment, actorId);
      return r.ok ? { ok: true, message: [r.message, r.warning].filter(Boolean).join(" ") } : r;
    },
  );
}

/**
 * Allocate on the coordinator's list (/allocate), one student a row (owner, 24 Nov 2026): the row leaves the list, so
 * success opens the page's "Allocated" dialog for that student, with their ID and OT cards to print, on the school year
 * the row was on. A refusal stays in the row.
 */
export async function allocateOneAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  let enrolmentId = "";
  const result = await guarded(
    "enrolment.allocate",
    allocateInput,
    formToObject(form),
    (d) => divisionInstitution(d.divisionId),
    async (actorId, data) => {
      [enrolmentId] = data.enrolment;
      const r = await allocateDivision(actorId, data);
      if (r.ok) await allocated(data.enrolment, actorId);
      return r;
    },
  );
  if (!result.ok) return result;
  const year = form.get("year");
  redirect(
    `/allocate?${new URLSearchParams({ allocated: enrolmentId, ...(typeof year === "string" && year && { year }) })}`,
  );
}
