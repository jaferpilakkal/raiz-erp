// A stored document as a PDF, and the response that serves it: for the staff's document route and a family's.
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { recordPrint, type Printer } from "@/lib/workflows/collection/print";
import { cardNumber, type CardSnapshot } from "./cards";
import type { CertificateSnapshot } from "./certificate";
import type { LetterSnapshot } from "./letter";
import { cardsPdf, certificateFile, letterFileName, letterPdf, moneyPdf } from "./read";

type Doc = { kind: string; snapshot: unknown; templateVersion: string; version: number };

/** The letter, one ID or OT card on its own page, or the leaving certificate; null for any other kind. */
export async function letterOrCardPdf(doc: Doc): Promise<{ pdf: Buffer; name: string } | null> {
  if (doc.kind === "admission_letter") {
    const snap = doc.snapshot as LetterSnapshot;
    return { pdf: await letterPdf(snap, doc.templateVersion), name: letterFileName(snap, doc.version) };
  }
  if (doc.kind === "leaving_certificate")
    return certificateFile(doc.snapshot as CertificateSnapshot, doc.templateVersion, doc.version);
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

/**
 * A money document, each serve recorded: `?via=print|download` (download when absent); the first is the original and
 * every later one draws COPY (requirements P2.11). The caller has checked that `who` may read it.
 */
export async function moneyResponse(
  req: NextRequest,
  who: Printer,
  doc: Parameters<typeof moneyPdf>[0] & { id: string },
) {
  const via = z.enum(["print", "download"]).safeParse(req.nextUrl.searchParams.get("via") ?? "download");
  if (!via.success) return new NextResponse(null, { status: 400 });
  const file = await recordPrint(who, doc.id, via.data, (copy, tx) => moneyPdf(doc, copy, tx));
  return pdfResponse(file.pdf, file.name, via.data === "download");
}

/** Next answers HEAD with GET; a HEAD (a link checker) must not record a receipt's original print. */
export const headNotAllowed = () => new NextResponse(null, { status: 405, headers: { allow: "GET" } });
