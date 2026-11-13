"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { newReference } from "@/lib/applications/reference";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { rateLimit } from "@/lib/db/rate-limit";
import { applicationInput } from "@/lib/validators/application";
import { formToObject } from "@/lib/validators/masters";
import { submitApplication } from "@/lib/workflows/applications";

export type SubmitState =
  undefined | { nonce: number; message: string; fields: Record<string, string>; values: Record<string, string> };

const PUBLIC_MAX = 10; // accepted forms per address …
const PUBLIC_WINDOW = 600; // … per 10 minutes (ADR-011)

const photoOf = (form: FormData) => {
  const f = form.get("photo");
  return f instanceof File && f.size > 0 ? f : null;
};

/** Typed values come back so the form can refill itself; a chosen file cannot, so the parent is told. */
const fail = (form: FormData, message: string, fields: Record<string, string> = {}): SubmitState => ({
  nonce: Date.now(),
  message: photoOf(form) ? `${message} Choose the photo again before you resend.` : message,
  fields,
  values: Object.fromEntries([...form].filter((e): e is [string, string] => typeof e[1] === "string")),
});

/**
 * The caller's address: Vercel's header first, then the first X-Forwarded-For hop.
 * shortcut: trusts these headers because Vercel sets them; on any other host a client can send its own, so
 * revisit (ADR-011) if hosting moves off Vercel.
 */
async function clientIp(): Promise<string> {
  const h = await headers();
  return (
    h.get("x-vercel-forwarded-for") || h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown"
  );
}

/** validate → authorize (manual) or rate limit (public) → one workflow. Returns an error state, or redirects. */
async function guarded(source: "public_form" | "manual", form: FormData): Promise<SubmitState> {
  const parsed = applicationInput.safeParse(formToObject(form));
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[String(i.path[0])] ??= i.message;
    return fail(form, "Please check the highlighted fields.", fields);
  }

  let actorId: string | null = null;
  if (source === "manual") {
    const user = await requireUser();
    const auth = authorize(user, "application.review", { institutionId: parsed.data.institutionId });
    if (!auth.ok) return fail(form, "You cannot enter forms for that institution.");
    actorId = user.id;
  } else if (!(await rateLimit("apply", await clientIp(), PUBLIC_MAX, PUBLIC_WINDOW))) {
    // counted only once the form is valid, so a parent correcting mistakes does not use up the allowance
    return fail(form, "Too many submissions from your connection. Please wait a few minutes and try again.");
  }

  const file = photoOf(form);
  const result = await submitApplication(
    actorId,
    source,
    parsed.data,
    file ? Buffer.from(await file.arrayBuffer()) : null,
  );
  if (!result.ok) {
    const { message, field } = result.error;
    return fail(form, message, field ? { [field]: message } : {});
  }
  revalidatePath("/dashboard");
  revalidatePath("/submissions");
  redirect(source === "manual" ? `/submissions?added=${result.reference}` : `/apply/done?ref=${result.reference}`);
}

/** Screen 3, no login. Honeypot first (ADR-011): a bot that fills the hidden field is shown a success and nothing is stored. */
export async function submitPublicApplicationAction(_prev: SubmitState, form: FormData): Promise<SubmitState> {
  if (String(form.get("website") ?? "") !== "") redirect(`/apply/done?ref=${newReference()}`);
  return guarded("public_form", form);
}

/** "+ Manual entry": the office fills the same form; source = manual. */
export async function submitManualApplicationAction(_prev: SubmitState, form: FormData): Promise<SubmitState> {
  return guarded("manual", form);
}
