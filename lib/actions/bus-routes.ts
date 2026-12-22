"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { routeInstitution } from "@/lib/db/transport/scope";
import { addRouteInput, removeRouteInput, saveRouteInput } from "@/lib/validators/bus-routes";
import { formToObject } from "@/lib/validators/masters";
import { addRoute, removeRoute, saveRoute } from "@/lib/workflows/transport/routes";
import type { ActionResult } from "./auth";

const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This route is not available to you." },
};

/** What a form sent, its ticked areas as a list. */
const fields = (form: FormData) => ({ ...formToObject(form), areaIds: form.getAll("areaIds") });

function refusal(error: z.ZodError): ActionResult {
  const issue = error.issues[0];
  if (issue.code === "invalid_format" && issue.path[0] !== "busId") return NOT_FOUND;
  return { ok: false, error: { code: "invalid", message: issue.message } };
}

function refresh(result: ActionResult) {
  // a trip filled meanwhile: the page reads its seats again and asks for the reason
  if (result.ok || result.error.code === "full") {
    revalidatePath("/transport/routes");
    revalidatePath("/transport/buses"); // the list of buses names their routes
  }
  return result;
}

export async function addRouteAction(
  institutionId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const parsed = addRouteInput.safeParse({ ...fields(form), institutionId });
  if (!parsed.success) return refusal(parsed.error);
  const user = await requireUser();
  if (!authorize(user, "transport.manage", { institutionId: parsed.data.institutionId }).ok) return NOT_FOUND;
  return refresh(await addRoute(user, parsed.data));
}

export async function saveRouteAction(routeId: string, form: FormData): Promise<ActionResult> {
  const parsed = saveRouteInput.safeParse({ ...fields(form), routeId });
  if (!parsed.success) return refusal(parsed.error);
  const user = await requireUser();
  const institutionId = await routeInstitution(parsed.data.routeId);
  if (!institutionId || !authorize(user, "transport.manage", { institutionId }).ok) return NOT_FOUND;
  return refresh(await saveRoute(user, parsed.data));
}

export async function removeRouteAction(routeId: string): Promise<ActionResult> {
  const parsed = removeRouteInput.safeParse({ routeId });
  if (!parsed.success) return NOT_FOUND;
  const user = await requireUser();
  const institutionId = await routeInstitution(parsed.data.routeId);
  if (!institutionId || !authorize(user, "transport.manage", { institutionId }).ok) return NOT_FOUND;
  return refresh(await removeRoute(user, parsed.data));
}
