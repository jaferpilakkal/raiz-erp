"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { circularInstitution } from "@/lib/db/teachers/circulars";
import { formToObject } from "@/lib/validators/masters";
import { postCircularInput, saveCircularInput, withdrawCircularInput } from "@/lib/validators/teachers";
import { postCircular, readCircular, saveCircular, withdrawCircular } from "@/lib/workflows/teachers/circulars";
import { chosenFile } from "@/lib/workflows/teachers/files";
import type { ActionResult } from "./auth";

const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This circular is not available to you." },
};

/** What a form sent, its ticked grades and classes as lists. */
const fields = (form: FormData) => ({
  ...formToObject(form),
  gradeIds: form.getAll("gradeIds"),
  divisionIds: form.getAll("divisionIds"),
});

function refusal(error: z.ZodError): ActionResult {
  const issue = error.issues[0];
  if (issue.code === "invalid_format") return NOT_FOUND;
  return { ok: false, error: { code: "invalid", message: issue.message } };
}

function refresh(result: ActionResult) {
  if (result.ok) {
    revalidatePath("/teachers/circulars");
    revalidatePath("/my");
  }
  return result;
}

export async function postCircularAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const parsed = postCircularInput.safeParse({ ...fields(form), institutionId });
  if (!parsed.success) return refusal(parsed.error);
  const user = await requireUser();
  if (!authorize(user, "circular.post", { institutionId: parsed.data.institutionId }).ok) return NOT_FOUND;
  return refresh(await postCircular(user, parsed.data, await chosenFile(form.get("file"))));
}

export async function saveCircularAction(circularId: string, form: FormData): Promise<ActionResult> {
  const parsed = saveCircularInput.safeParse({ ...fields(form), circularId });
  if (!parsed.success) return refusal(parsed.error);
  const user = await requireUser();
  const institutionId = await circularInstitution(parsed.data.circularId);
  if (!institutionId || !authorize(user, "circular.post", { institutionId }).ok) return NOT_FOUND;
  return refresh(await saveCircular(user, parsed.data, await chosenFile(form.get("file"))));
}

export async function withdrawCircularAction(circularId: string): Promise<ActionResult> {
  const parsed = withdrawCircularInput.safeParse({ circularId });
  if (!parsed.success) return NOT_FOUND;
  const user = await requireUser();
  const institutionId = await circularInstitution(parsed.data.circularId);
  if (!institutionId || !authorize(user, "circular.post", { institutionId }).ok) return NOT_FOUND;
  return refresh(await withdrawCircular(user, parsed.data));
}

/** A teacher opened it on My page. */
export async function readCircularAction(circularId: string): Promise<ActionResult> {
  const parsed = withdrawCircularInput.safeParse({ circularId });
  if (!parsed.success) return NOT_FOUND;
  const user = await requireUser();
  const institutionId = await circularInstitution(parsed.data.circularId);
  // whose circular it is, live and for teachers, is the workflow's to say
  if (!institutionId || !authorize(user, "class.teach", { institutionId }).ok) return NOT_FOUND;
  const result = await readCircular(user, parsed.data.circularId);
  if (result.ok) revalidatePath("/my");
  return result;
}
