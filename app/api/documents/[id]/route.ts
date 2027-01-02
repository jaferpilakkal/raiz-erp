import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { MONEY_KINDS, readDocument } from "@/lib/documents/read";
import { headNotAllowed, letterOrCardPdf, moneyResponse, pdfResponse } from "@/lib/documents/response";

/**
 * GET a document version as a PDF (ADR-008): signed-in staff who may read it in the enrolment's institution
 * (`letter.read` for a letter, `document.read` for a card or certificate).
 * A letter, or one ID or OT card on its own page (the "Allocated" dialog's Print). A malformed, unknown or
 * out-of-scope id is the same 404. `?download=1` saves it; otherwise it opens (Print).
 * A money document (receipt, refund letter, credit note) is read under fee collection's scope and each serve is recorded: `?via=print|download`
 * (download when absent), the first is the original and every later one draws COPY (requirements P2.11).
 * A receipt whose payment is cancelled draws CANCELLED and the credit-note number at render; its stored snapshot is unchanged.
 */
export const HEAD = headNotAllowed;

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const doc = await readDocument(user, (await params).id);
  if (!doc) return new NextResponse(null, { status: 404 });
  if (MONEY_KINDS.includes(doc.kind)) return moneyResponse(req, user, doc);
  const file = await letterOrCardPdf(doc);
  const attach = req.nextUrl.searchParams.has("download");
  return file ? pdfResponse(file.pdf, file.name, attach) : new NextResponse(null, { status: 404 });
}
