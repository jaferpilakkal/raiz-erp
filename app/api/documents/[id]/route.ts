import { z } from "zod";
import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import type { CardSnapshot } from "@/lib/documents/cards";
import type { LetterSnapshot } from "@/lib/documents/letter";
import type { ReceiptSnapshot } from "@/lib/documents/receipt";
import { cardsPdf, letterFileName, letterPdf, readDocument, receiptFileName, receiptPdf } from "@/lib/documents/read";
import { recordPrint } from "@/lib/workflows/collection/print";

/**
 * GET a document version as a PDF (ADR-008): signed-in staff with `document.read` in the enrolment's institution.
 * A letter, or one ID or OT card on its A4 sheet (the "Allocated" dialog's Print). A malformed, unknown or
 * out-of-scope id is the same 404. `?download=1` saves it; otherwise it opens (Print).
 * A money document (the receipt) is read under fee collection's scope and each serve is recorded: `?via=print|download`
 * (download when absent), the first is the original and every later one draws COPY (requirements P2.11).
 */
/** Next answers HEAD with GET; a HEAD (a link checker) must not record a receipt's original print. */
export function HEAD() {
  return new NextResponse(null, { status: 405, headers: { allow: "GET" } });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const doc = await readDocument(user, (await params).id);
  if (!doc) return new NextResponse(null, { status: 404 });
  let pdf: Buffer, name: string;
  let attach = req.nextUrl.searchParams.has("download");
  if (doc.kind === "admission_letter") {
    const snap = doc.snapshot as LetterSnapshot;
    [pdf, name] = [await letterPdf(snap, doc.templateVersion), letterFileName(snap, doc.version)];
  } else if (doc.kind === "receipt") {
    const via = z.enum(["print", "download"]).safeParse(req.nextUrl.searchParams.get("via") ?? "download");
    if (!via.success) return new NextResponse(null, { status: 400 });
    const snap = doc.snapshot as ReceiptSnapshot;
    attach = via.data === "download";
    pdf = await recordPrint(user, doc.id, via.data, (copy) => receiptPdf(snap, doc.templateVersion, copy));
    name = receiptFileName(snap);
  } else if (doc.kind === "id_card" || doc.kind === "ot_card") {
    const snapshot = doc.snapshot as CardSnapshot;
    const label = `${doc.kind === "id_card" ? "ID" : "OT"} card ${snapshot.qr}`; // the QR is the admission number
    pdf = await cardsPdf([{ snapshot, templateVersion: doc.templateVersion }], label);
    name = `${label.replace(/[^A-Za-z0-9-]+/g, "-")}-v${doc.version}.pdf`;
  } else {
    return new NextResponse(null, { status: 404 }); // credit notes and refund letters come with M14
  }
  const disposition = attach ? "attachment" : "inline";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${disposition}; filename="${name}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
