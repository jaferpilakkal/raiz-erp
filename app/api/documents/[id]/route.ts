import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import type { CardSnapshot } from "@/lib/documents/cards";
import type { LetterSnapshot } from "@/lib/documents/letter";
import { cardsPdf, letterFileName, letterPdf, readDocument } from "@/lib/documents/read";

/**
 * GET a document version as a PDF (ADR-008): signed-in staff with `document.read` in the enrolment's institution.
 * A letter, or one ID or OT card on its A4 sheet (the "Allocated" dialog's Print). A malformed, unknown or
 * out-of-scope id is the same 404. `?download=1` saves it; otherwise it opens (Print).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const doc = await readDocument(user, (await params).id);
  if (!doc) return new NextResponse(null, { status: 404 });
  let pdf: Buffer, name: string;
  if (doc.kind === "admission_letter") {
    const snap = doc.snapshot as LetterSnapshot;
    [pdf, name] = [await letterPdf(snap, doc.templateVersion), letterFileName(snap, doc.version)];
  } else {
    const snapshot = doc.snapshot as CardSnapshot;
    const label = `${doc.kind === "id_card" ? "ID" : "OT"} card ${snapshot.qr}`; // the QR is the admission number
    pdf = await cardsPdf([{ snapshot, templateVersion: doc.templateVersion }], label);
    name = `${label.replace(/[^A-Za-z0-9-]+/g, "-")}-v${doc.version}.pdf`;
  }
  const disposition = req.nextUrl.searchParams.has("download") ? "attachment" : "inline";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${disposition}; filename="${name}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
