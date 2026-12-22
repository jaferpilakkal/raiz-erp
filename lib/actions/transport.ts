"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { busInstitutionFor } from "@/lib/db/transport/scope";
import { formToObject } from "@/lib/validators/masters";
import { addBusInput, removeBusInput, saveBusInput, saveCrewInput, tripTimesInput } from "@/lib/validators/transport";
import { addBus, removeBus, saveBus, saveCrew, saveTripTimes } from "@/lib/workflows/transport/buses";
import { chosenFile } from "@/lib/workflows/transport/files";
import { newPhoneCode } from "@/lib/workflows/transport/phone";
import type { ActionResult } from "./auth";

const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This bus is not available to you." },
};

function refusal(error: z.ZodError): ActionResult {
  const issue = error.issues[0];
  if (issue.code === "invalid_format" && issue.path.at(-1)?.toString().endsWith("Id")) return NOT_FOUND;
  return { ok: false, error: { code: "invalid", message: issue.message } };
}

function refresh(result: ActionResult) {
  if (result.ok) revalidatePath("/transport", "layout");
  return result;
}

const withIds = (form: FormData) => ({
  ...formToObject(form),
  institutionIds: form.getAll("institutionIds"),
});

/** The signed-in user when the bus is theirs to change (gap 12). */
async function keeper(busId: string) {
  const user = await requireUser();
  const institutionId = await busInstitutionFor(user, busId);
  return institutionId && authorize(user, "transport.manage", { institutionId }).ok ? user : null;
}

export async function addBusAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const parsed = addBusInput.safeParse(withIds(form));
  if (!parsed.success) return refusal(parsed.error);
  const user = await requireUser();
  if (!parsed.data.institutionIds.some((institutionId) => authorize(user, "transport.manage", { institutionId }).ok))
    return NOT_FOUND;
  return refresh(await addBus(user, parsed.data));
}

export async function saveBusAction(busId: string, form: FormData): Promise<ActionResult> {
  const parsed = saveBusInput.safeParse({ ...withIds(form), busId });
  if (!parsed.success) return refusal(parsed.error);
  const user = await keeper(parsed.data.busId);
  if (!user) return NOT_FOUND;
  return refresh(
    await saveBus(user, parsed.data, {
      mulkiyah: await chosenFile(form.get("mulkiyah")),
      photo1: await chosenFile(form.get("photo1")),
      photo2: await chosenFile(form.get("photo2")),
    }),
  );
}

export async function saveCrewAction(
  busId: string,
  role: "driver" | "supervisor",
  form: FormData,
): Promise<ActionResult> {
  const parsed = saveCrewInput.safeParse({ ...formToObject(form), busId, role });
  if (!parsed.success) return refusal(parsed.error);
  const user = await keeper(parsed.data.busId);
  if (!user) return NOT_FOUND;
  return refresh(
    await saveCrew(user, parsed.data, {
      licence: await chosenFile(form.get("licence")),
      emiratesId: await chosenFile(form.get("emiratesId")),
      photo: await chosenFile(form.get("photo")),
    }),
  );
}

export async function saveTripTimesAction(busId: string, form: FormData): Promise<ActionResult> {
  const parsed = tripTimesInput.safeParse({ ...formToObject(form), busId });
  if (!parsed.success) return refusal(parsed.error);
  const user = await keeper(parsed.data.busId);
  if (!user) return NOT_FOUND;
  return refresh(await saveTripTimes(user, parsed.data));
}

export async function removeBusAction(busId: string): Promise<ActionResult> {
  const parsed = removeBusInput.safeParse({ busId });
  if (!parsed.success) return NOT_FOUND;
  const user = await keeper(parsed.data.busId);
  if (!user) return NOT_FOUND;
  return refresh(await removeBus(user, parsed.data.busId));
}

/** The one time a phone's code leaves the server: to the screen of who made it, never in an address or a message. */
export async function newPhoneCodeAction(busId: string): Promise<{ ok: true; code: string } | ActionResult> {
  const parsed = removeBusInput.safeParse({ busId });
  if (!parsed.success) return NOT_FOUND;
  const user = await keeper(parsed.data.busId);
  if (!user) return NOT_FOUND;
  const result = await newPhoneCode(user, parsed.data.busId);
  if (result.ok) revalidatePath("/transport", "layout");
  return result;
}
