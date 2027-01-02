// Document delivery (architecture §3 "Document download"): scope check, then the PDF rendered from the stored snapshot.
import { and, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { authorize, type AuthUser } from "@/lib/authz";
import { collectionScope } from "@/lib/db/collection";
import { db, type Db, type Tx } from "@/lib/db/client";
import { divisionCards, documentWithScope } from "@/lib/db/documents";
import { enrolment, payment } from "@/lib/db/schema";
import { qrPng, type CardSnapshot } from "./cards";
import type { CertificateSnapshot } from "./certificate";
import { LETTER_TEMPLATE, type LetterSnapshot } from "./letter";
import { CARD_TEMPLATES, renderCardsPdf } from "./pdf/cards";
import { CERTIFICATE_TEMPLATES, renderCertificatePdf } from "./pdf/certificate";
import { renderCreditNotePdf, renderRefundLetterPdf } from "./pdf/refund";
import { renderReceiptPdf } from "./pdf/receipt";
import { renderSlipsPdf } from "./pdf/slip";
import { renderAppraisalPdf } from "./pdf/appraisal";
import type { AppraisalSnapshot } from "./appraisal";
import {
  CREDIT_NOTE_TEMPLATES,
  REFUND_LETTER_TEMPLATES,
  type CreditNoteSnapshot,
  type RefundLetterSnapshot,
} from "./refund";
import { RECEIPT_TEMPLATES, type ReceiptSnapshot } from "./receipt";
import { LETTER_TEMPLATES, renderLetterPdf } from "./pdf/letter";
import type { SlipLine } from "./slip";

/** Money documents are read under fee collection's rule (ADR-028), never under `document.read`. */
export const MONEY_KINDS = ["receipt", "credit_note", "refund_letter"];

/**
 * The document if this user may read it; null for any refusal. In its enrolment's institution a letter needs
 * `letter.read` (never the coordinator, ADR-067) and a card or certificate `document.read`; a money document needs `fee.read` and an enrolment within `collectionScope` (plan M12
 * decision 12), so the coordinator gets nothing and the officer and the accountant read it all year.
 */
export async function readDocument(user: AuthUser, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const d = await documentWithScope(id);
  if (!d) return null;
  if (MONEY_KINDS.includes(d.doc.kind)) {
    const scope = collectionScope(user);
    if (!scope || !authorize(user, "fee.read", { institutionId: d.institutionId }).ok) return null;
    const [seen] = await db()
      .select({ id: enrolment.id })
      .from(enrolment)
      .where(and(scope, eq(enrolment.id, d.doc.enrolmentId)));
    return seen ? d.doc : null;
  }
  const action = d.doc.kind === "admission_letter" ? "letter.read" : "document.read";
  return authorize(user, action, { institutionId: d.institutionId }).ok ? d.doc : null;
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

/** A 5-minute signed URL for a private file (standards §1.5): a photo, a logo, a form's or a student's document. */
export async function signedUrl(
  bucket: "photos" | "institution-assets" | "documents" | "staff-files" | "teachers" | "transport",
  path: string | null,
  seconds = 300,
) {
  if (!path) return null;
  const { data } = await supabaseAdmin().storage.from(bucket).createSignedUrl(path, seconds);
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

export async function receiptPdf(
  snap: ReceiptSnapshot,
  templateVersion: string,
  copy: boolean,
  cancelled: { creditNoteNo: string } | null = null,
) {
  if (!RECEIPT_TEMPLATES.includes(templateVersion)) throw new Error(`No renderer for template ${templateVersion}`);
  return renderReceiptPdf(snap, await image("institution-assets", snap.institution.logo), copy, cancelled);
}

/** The credit-note number if this receipt's payment has been cancelled, else null: drawn at render, never stored (P2.11). */
export async function cancelledStamp(paymentId: string | null, exec: Db | Tx = db()) {
  if (!paymentId) return null;
  const [p] = await exec
    .select({ no: payment.creditNoteNo })
    .from(payment)
    .where(and(eq(payment.id, paymentId), isNotNull(payment.cancelledAt)));
  return p?.no ? { creditNoteNo: p.no } : null;
}

type MoneyDoc = { kind: string; paymentId: string | null; snapshot: unknown; templateVersion: string };

/**
 * A money document as a PDF and its file name (plan M14 decision 6): a receipt (with CANCELLED when its payment is),
 * a refund letter or a credit note. `copy` marks every print after the first.
 */
export async function moneyPdf(doc: MoneyDoc, copy: boolean, exec?: Tx): Promise<{ pdf: Buffer; name: string }> {
  const file = (prefix: string, no: string) => `${prefix}-${no.replace(/[^A-Za-z0-9-]+/g, "-")}.pdf`;
  if (doc.kind === "receipt") {
    const snap = doc.snapshot as ReceiptSnapshot;
    const pdf = await receiptPdf(snap, doc.templateVersion, copy, await cancelledStamp(doc.paymentId, exec));
    return { pdf, name: receiptFileName(snap) };
  }
  if (doc.kind === "refund_letter") {
    const snap = doc.snapshot as RefundLetterSnapshot;
    if (!REFUND_LETTER_TEMPLATES.includes(doc.templateVersion))
      throw new Error(`No renderer for template ${doc.templateVersion}`);
    const pdf = await renderRefundLetterPdf(snap, await image("institution-assets", snap.institution.logo), copy);
    return { pdf, name: file("refund-letter", snap.creditNoteNo) };
  }
  if (doc.kind === "credit_note") {
    const snap = doc.snapshot as CreditNoteSnapshot;
    if (!CREDIT_NOTE_TEMPLATES.includes(doc.templateVersion))
      throw new Error(`No renderer for template ${doc.templateVersion}`);
    const pdf = await renderCreditNotePdf(snap, await image("institution-assets", snap.institution.logo), copy);
    return { pdf, name: file("credit-note", snap.creditNoteNo) };
  }
  throw new Error(`Not a money document: ${doc.kind}`);
}

/** "receipt-RLC-T2-2027-0861.pdf": the receipt number as printed, kept to safe file-name characters. */
export const receiptFileName = (snap: ReceiptSnapshot) =>
  `receipt-${snap.invoiceNo.replace(/[^A-Za-z0-9-]+/g, "-")}.pdf`;

/** Cards as a PDF (screen 9's Print ID cards / Print OT cards, or one card), each on its own page with its photo and QR. */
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

/** A leaving certificate and its file name: "leaving-certificate-RLC-TC-0007.pdf", a correction's with its version. */
export async function certificateFile(snap: CertificateSnapshot, templateVersion: string, version: number) {
  if (!CERTIFICATE_TEMPLATES.includes(templateVersion)) throw new Error(`No renderer for template ${templateVersion}`);
  const no = snap.number.replace(/[^A-Za-z0-9-]+/g, "-");
  return {
    pdf: await renderCertificatePdf(snap, await image("institution-assets", snap.institution.logo)),
    name: `leaving-certificate-${no}${version > 1 ? `-v${version}` : ""}.pdf`,
  };
}

/** Salary slips (H8) of one institution's month, a page each. */
export async function slipsPdf(slips: SlipLine[]) {
  const { letterhead, logo } = slips[0].snapshot.institution;
  const [head, mark] = await Promise.all([image("institution-assets", letterhead ?? null), image("institution-assets", logo)]); // prettier-ignore
  return renderSlipsPdf(slips, { letterhead: head, logo: mark });
}

/** A finished appraisal's PDF (H10). */
export const appraisalPdf = async (snap: AppraisalSnapshot) =>
  renderAppraisalPdf(snap, await image("institution-assets", snap.institution.logo));
