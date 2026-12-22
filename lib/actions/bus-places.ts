"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { enrolmentScope } from "@/lib/db/students";
import { formToObject } from "@/lib/validators/masters";
import { orderInput, placeInput, savePlaceInput, verifyPinInput } from "@/lib/validators/transport-places";
import { busInstitutionFor } from "@/lib/db/transport/scope";
import { verifyPin } from "@/lib/workflows/transport/pin";
import { placeStudent, saveOrder, savePlace } from "@/lib/workflows/transport/places";
import type { ActionResult } from "./auth";

const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This student is not available to you." },
};

function refusal(error: z.ZodError): ActionResult {
  const issue = error.issues[0];
  if (issue.path[0] === "enrolmentId") return NOT_FOUND;
  return { ok: false, error: { code: "invalid", message: issue.message } };
}

/** The signed-in user when they keep transport at the child's institution. */
async function keeper(enrolmentId: string) {
  const user = await requireUser();
  const scope = await enrolmentScope(enrolmentId);
  return scope && authorize(user, "transport.manage", { institutionId: scope.institutionId }).ok ? user : null;
}

function refresh(result: ActionResult) {
  // a trip filled meanwhile: the page reads its seats again and asks for the reason
  if (result.ok || result.error.code === "full") revalidatePath("/transport", "layout");
  return result;
}

/** "Place" (R2). */
export async function placeAction(
  enrolmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const parsed = placeInput.safeParse({ ...formToObject(form), enrolmentId });
  if (!parsed.success) return refusal(parsed.error);
  const user = await keeper(parsed.data.enrolmentId);
  return user ? refresh(await placeStudent(user, parsed.data)) : NOT_FOUND;
}

/** Transport behind the switch (R3): another route, another number, or off the bus. */
export async function savePlaceAction(enrolmentId: string, form: FormData): Promise<ActionResult> {
  const parsed = savePlaceInput.safeParse({ ...formToObject(form), enrolmentId });
  if (!parsed.success) return refusal(parsed.error);
  const user = await keeper(parsed.data.enrolmentId);
  return user ? refresh(await savePlace(user, parsed.data)) : NOT_FOUND;
}

/** "Verify" in the pin's window (R3). */
export async function verifyPinAction(
  enrolmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const parsed = verifyPinInput.safeParse({ ...formToObject(form), enrolmentId });
  if (!parsed.success) return refusal(parsed.error);
  const user = await keeper(parsed.data.enrolmentId);
  if (!user) return NOT_FOUND;
  const result = await verifyPin(user, parsed.data);
  // a pin that moved: the window shows the new one beside the refusal
  if (result.ok || result.error.code === "moved") revalidatePath("/transport", "layout");
  return result;
}

/** The pick-up order behind the switch of a bus's list (R6). */
export async function saveOrderAction(busId: string, trip: number, form: FormData): Promise<ActionResult> {
  const parsed = orderInput.safeParse({ order: {}, ...formToObject(form), busId, trip });
  const notThere: ActionResult = {
    ok: false,
    error: { code: "not_found", message: "This bus is not available to you." },
  };
  if (!parsed.success) return parsed.error.issues[0].path[0] === "busId" ? notThere : refusal(parsed.error);
  const user = await requireUser();
  const at = await busInstitutionFor(user, parsed.data.busId);
  if (!at || !authorize(user, "transport.manage", { institutionId: at }).ok) return notThere;
  return refresh(await saveOrder(user, parsed.data));
}
