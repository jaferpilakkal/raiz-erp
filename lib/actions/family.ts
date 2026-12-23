"use server";

// What a signed-in family does. The family comes from the session and the child from a year checked against its scope,
// never from the form; instead of authorize(), `requireFamily`.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFamily } from "@/lib/auth/family";
import { familyYear, isOpen } from "@/lib/db/family/children";
import { askChangeInput } from "@/lib/validators/families";
import { askChange, takeBackChange } from "@/lib/workflows/family/requests";
import type { ActionResult } from "./auth";

const refuse = (code: string, message: string): ActionResult => ({ ok: false, error: { code, message } });

/** "Ask for a change" on a child's page: the family's contacts, or that child's health. */
export async function askChangeAction(
  enrolmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const user = await requireFamily();
  const year = await familyYear(user, enrolmentId);
  if (!year) return refuse("not_found", "This child is not available to you.");
  const parsed = askChangeInput.safeParse({
    familyId: user.familyId,
    about: form.get("about"),
    studentId: year.studentId,
    ask: form.get("ask"),
  });
  if (!parsed.success) return refuse("invalid", parsed.error.issues[0]!.message);
  if (!isOpen(year)) return refuse("left", "No change can be asked for a child who has left.");
  const result = await askChange(user.userId, parsed.data);
  if (!result.ok) return result;
  revalidatePath("/family", "layout");
  return { ok: true, message: "Sent to the office." };
}

export async function takeBackChangeAction(requestId: string): Promise<ActionResult> {
  const user = await requireFamily();
  const id = z.uuid().safeParse(requestId);
  if (!id.success) return refuse("not_found", "This request is not available to you.");
  const result = await takeBackChange(user.userId, { familyId: user.familyId, requestId: id.data });
  if (!result.ok) return result;
  revalidatePath("/family", "layout");
  return { ok: true, message: "Taken back." };
}
