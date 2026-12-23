// A stored letter or card as a PDF, and the response that serves a PDF: for the staff's document route and a family's.
import { NextResponse } from "next/server";
import { cardNumber, type CardSnapshot } from "./cards";
import type { LetterSnapshot } from "./letter";
import { cardsPdf, letterFileName, letterPdf } from "./read";

type Doc = { kind: string; snapshot: unknown; templateVersion: string; version: number };

/** The letter, or one ID or OT card on its own page; null for any other kind. */
export async function letterOrCardPdf(doc: Doc): Promise<{ pdf: Buffer; name: string } | null> {
  if (doc.kind === "admission_letter") {
    const snap = doc.snapshot as LetterSnapshot;
    return { pdf: await letterPdf(snap, doc.templateVersion), name: letterFileName(snap, doc.version) };
  }
  if (doc.kind !== "id_card" && doc.kind !== "ot_card") return null;
  const snapshot = doc.snapshot as CardSnapshot;
  const label = `${doc.kind === "id_card" ? "ID" : "OT"} card ${cardNumber(snapshot)}`; // never the names and mobiles the QR has
  return {
    pdf: await cardsPdf([{ snapshot, templateVersion: doc.templateVersion }], label),
    name: `${label.replace(/[^A-Za-z0-9-]+/g, "-")}-v${doc.version}.pdf`,
  };
}

/** `attach` saves it; otherwise it opens. */
export const pdfResponse = (pdf: Buffer, name: string, attach: boolean) =>
  new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${attach ? "attachment" : "inline"}; filename="${name}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
