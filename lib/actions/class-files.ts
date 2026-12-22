"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { classAccess } from "@/lib/db/teachers/classes";
import { reportCardInput, timetableInput } from "@/lib/validators/teachers";
import { uploadReportCard, uploadTimetable } from "@/lib/workflows/teachers/class-files";
import { chosenFile, type RemarkFile } from "@/lib/workflows/teachers/files";
import type { ActionResult } from "./auth";

const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This class is not available to you." },
};

/** validate → the class is the actor's today as its teacher → a chosen file → one workflow → typed result. */
async function upload<S extends z.ZodType<{ divisionId: string }>>(
  schema: S,
  input: unknown,
  form: FormData,
  workflow: (actor: AuthUser, data: z.output<S>, file: RemarkFile) => Promise<ActionResult>,
): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue.code === "invalid_format") return NOT_FOUND;
    return { ok: false, error: { code: "invalid", message: issue.message } };
  }
  const user = await requireUser();
  const access = await classAccess(user, parsed.data.divisionId, today());
  if (access?.as !== "teacher" || !authorize(user, "class.teach", access).ok) return NOT_FOUND;
  const file = await chosenFile(form.get("file"));
  if (!file) return { ok: false, error: { code: "invalid", message: "Choose a file" } };
  const result = await workflow(user, parsed.data, file);
  if (result.ok) revalidatePath("/class", "layout");
  return result;
}

export async function uploadReportCardAction(
  divisionId: string,
  enrolmentId: string,
  term: number,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return upload(reportCardInput, { divisionId, enrolmentId, term }, form, uploadReportCard);
}

export async function uploadTimetableAction(
  divisionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  return upload(timetableInput, { divisionId }, form, uploadTimetable);
}
