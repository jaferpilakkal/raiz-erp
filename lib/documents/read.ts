// Document delivery (architecture §3 "Document download"): scope check, then the PDF rendered from the stored snapshot.
import { z } from "zod";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { authorize, type AuthUser } from "@/lib/authz";
import { documentWithScope } from "@/lib/db/documents";
import { LETTER_TEMPLATE, type LetterSnapshot } from "./letter";
import { renderLetterPdf } from "./pdf/letter";

/** The document if this user may read it (`document.read` in its enrolment's institution); null for any refusal. */
export async function readDocument(user: AuthUser, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const d = await documentWithScope(id);
  if (!d || !authorize(user, "document.read", { institutionId: d.institutionId }).ok) return null;
  return d.doc;
}

/** A private image's bytes, or null when there is none (the template then prints its empty box). */
async function image(bucket: "photos" | "institution-assets", path: string | null) {
  if (!path) return null;
  const { data, error } = await supabaseAdmin().storage.from(bucket).download(path);
  return error || !data ? null : Buffer.from(await data.arrayBuffer());
}

/** A 5-minute signed URL for a private image (standards §1.5), for the Letter tab and the masters screen. */
export async function signedUrl(bucket: "photos" | "institution-assets", path: string | null) {
  if (!path) return null;
  const { data } = await supabaseAdmin().storage.from(bucket).createSignedUrl(path, 300);
  return data?.signedUrl ?? null;
}

export async function letterPdf(snap: LetterSnapshot, templateVersion = LETTER_TEMPLATE) {
  // a layout change keeps the old template for old versions (ADR-008); until one exists, refuse to guess
  if (templateVersion !== LETTER_TEMPLATE) throw new Error(`No renderer for template ${templateVersion}`);
  const [letterhead, logo, photo] = await Promise.all([
    image("institution-assets", snap.institution.letterhead),
    image("institution-assets", snap.institution.logo),
    image("photos", snap.photo),
  ]);
  return renderLetterPdf(snap, { letterhead, logo, photo });
}

/** "admission-letter-RZ-2024-118-v2.pdf": the admission number as printed, kept to safe file-name characters. */
export function letterFileName(snap: LetterSnapshot, version: number) {
  const no = snap.sections.flatMap((x) => x.rows).find((r) => r.label === "Admission number")?.value ?? "";
  return `admission-letter-${no.replace(/[^A-Za-z0-9-]+/g, "-")}-v${version}.pdf`;
}
