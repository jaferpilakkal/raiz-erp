"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { newReference } from "@/lib/applications/reference";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { authorize } from "@/lib/authz";
import { rateLimit } from "@/lib/db/rate-limit";
import { MAX_PHOTO_BYTES, processPhoto } from "@/lib/uploads/photo";
import { applicationInput } from "@/lib/validators/application";
import { formToObject } from "@/lib/validators/masters";
import { photoPathFor, submitApplication } from "@/lib/workflows/applications";

export type SubmitState =
  undefined | { nonce: number; message: string; fields: Record<string, string>; values: Record<string, string> };

const PUBLIC_MAX = 10; // submissions per IP …
const PUBLIC_WINDOW = 600; // … per 10 minutes (ADR-011)

const fail = (form: FormData, message: string, fields: Record<string, string> = {}): SubmitState => ({
  nonce: Date.now(),
  message,
  fields,
  values: Object.fromEntries([...form].filter((e): e is [string, string] => typeof e[1] === "string")),
});

/** The caller's address: Vercel's header first, then the first X-Forwarded-For hop. */
async function clientIp(): Promise<string> {
  const h = await headers();
  return (
    h.get("x-vercel-forwarded-for") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? h.get("x-real-ip") ?? "unknown"
  );
}

const PHOTO_ERROR = {
  too_large: "The photo is larger than 2 MB. Choose a smaller one.",
  not_an_image: "The photo must be a JPEG, PNG or WebP image.",
} as const;

/** validate → (authorize) → photo → one workflow. Returns an error state, or redirects on success. */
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
  }

  const id = crypto.randomUUID();
  let photoPath: string | null = null;
  const file = form.get("photo");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_PHOTO_BYTES) return fail(form, PHOTO_ERROR.too_large, { photo: PHOTO_ERROR.too_large });
    const photo = await processPhoto(Buffer.from(await file.arrayBuffer()));
    if (!photo.ok) return fail(form, PHOTO_ERROR[photo.reason], { photo: PHOTO_ERROR[photo.reason] });
    photoPath = photoPathFor(id);
    const { error } = await supabaseAdmin()
      .storage.from("photos")
      .upload(photoPath, photo.jpeg, { contentType: "image/jpeg" });
    if (error) return fail(form, "We could not store the photo. Please try again.");
  }

  let result;
  try {
    result = await submitApplication(actorId, source, id, parsed.data, photoPath);
  } catch (e) {
    if (photoPath) await supabaseAdmin().storage.from("photos").remove([photoPath]);
    throw e;
  }
  if (!result.ok) {
    if (photoPath) await supabaseAdmin().storage.from("photos").remove([photoPath]);
    return fail(form, result.error.message);
  }
  revalidatePath("/dashboard");
  revalidatePath("/submissions");
  redirect(source === "manual" ? `/submissions?added=${result.reference}` : `/apply/done?ref=${result.reference}`);
}

/** Screen 3, no login. Honeypot and rate limit first (ADR-011); anything that trips them looks like a success. */
export async function submitPublicApplicationAction(_prev: SubmitState, form: FormData): Promise<SubmitState> {
  if (String(form.get("website") ?? "") !== "") redirect(`/apply/done?ref=${newReference()}`); // a bot filled the hidden field
  if (!(await rateLimit("apply", await clientIp(), PUBLIC_MAX, PUBLIC_WINDOW)))
    return fail(form, "Too many submissions from your connection. Please wait a few minutes and try again.");
  return guarded("public_form", form);
}

/** "+ Manual entry": the office fills the same form; source = manual. */
export async function submitManualApplicationAction(_prev: SubmitState, form: FormData): Promise<SubmitState> {
  return guarded("manual", form);
}
