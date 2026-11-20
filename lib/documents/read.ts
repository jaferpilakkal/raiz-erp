// Document delivery (architecture §3 "Document download"): scope check, then the PDF rendered from the stored snapshot.
import { z } from "zod";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { authorize, type AuthUser } from "@/lib/authz";
import { divisionCards, documentWithScope } from "@/lib/db/documents";
import { qrPng, type CardSnapshot } from "./cards";
import { LETTER_TEMPLATE, type LetterSnapshot } from "./letter";
import { CARD_TEMPLATES, renderCardsPdf } from "./pdf/cards";
import { LETTER_TEMPLATES, renderLetterPdf } from "./pdf/letter";

/** The document if this user may read it (`document.read` in its enrolment's institution); null for any refusal. */
export async function readDocument(user: AuthUser, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const d = await documentWithScope(id);
  if (!d || !authorize(user, "document.read", { institutionId: d.institutionId }).ok) return null;
  return d.doc;
}

/** A division's current cards of one kind if this user may read them (`document.read` in its institution); else null. */
export async function readDivisionCards(user: AuthUser, divisionId: string, kind: "id_card" | "ot_card") {
  if (!z.uuid().safeParse(divisionId).success) return null;
  const sheet = await divisionCards(divisionId, kind);
  return sheet && authorize(user, "document.read", { institutionId: sheet.institutionId }).ok ? sheet : null;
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
  // a layout change keeps the old template for old versions (ADR-008); an unknown one is refused, never guessed
  if (!LETTER_TEMPLATES.includes(templateVersion)) throw new Error(`No renderer for template ${templateVersion}`);
  const [letterhead, logo, photo] = await Promise.all([
    image("institution-assets", snap.institution.letterhead),
    image("institution-assets", snap.institution.logo),
    image("photos", snap.photo),
  ]);
  return renderLetterPdf(snap, { letterhead, logo, photo }, templateVersion);
}

/** A sheet of cards (screen 9's Print ID cards / Print OT cards), each with its photo and the QR of its admission number. */
export async function cardsPdf(cards: { snapshot: CardSnapshot; templateVersion: string }[], title: string) {
  const unknown = cards.find((c) => !CARD_TEMPLATES.includes(c.templateVersion));
  if (unknown) throw new Error(`No renderer for template ${unknown.templateVersion}`);
  const printed = await Promise.all(
    cards.map(async ({ snapshot, templateVersion }) => ({
      snap: snapshot,
      photo: await image("photos", snapshot.photo ?? null),
      qr: await qrPng(snapshot.qr),
      template: templateVersion,
    })),
  );
  return renderCardsPdf(printed, title);
}

/** "admission-letter-RZ-2024-118-v2.pdf": the admission number as printed, kept to safe file-name characters. */
export function letterFileName(snap: LetterSnapshot, version: number) {
  const no = snap.sections.flatMap((x) => x.rows).find((r) => r.label === "Admission number")?.value ?? "";
  return `admission-letter-${no.replace(/[^A-Za-z0-9-]+/g, "-")}-v${version}.pdf`;
}
