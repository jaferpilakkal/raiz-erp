import { z } from "zod";
import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { MONEY_KINDS, moneyPdf, readDocument } from "@/lib/documents/read";
import { letterOrCardPdf, pdfResponse } from "@/lib/documents/response";
import { recordPrint } from "@/lib/workflows/collection/print";

/**
 * GET a document version as a PDF (ADR-008): signed-in staff with `document.read` in the enrolment's institution.
 * A letter, or one ID or OT card on its own page (the "Allocated" dialog's Print). A malformed, unknown or
 * out-of-scope id is the same 404. `?download=1` saves it; otherwise it opens (Print).
 * A money document (receipt, refund letter, credit note) is read under fee collection's scope and each serve is recorded: `?via=print|download`
 * (download when absent), the first is the original and every later one draws COPY (requirements P2.11).
 * A receipt whose payment is cancelled draws CANCELLED and the credit-note number at render; its stored snapshot is unchanged.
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
  let file: { pdf: Buffer; name: string } | null;
  let attach = req.nextUrl.searchParams.has("download");
  if (MONEY_KINDS.includes(doc.kind)) {
    const via = z.enum(["print", "download"]).safeParse(req.nextUrl.searchParams.get("via") ?? "download");
    if (!via.success) return new NextResponse(null, { status: 400 });
    attach = via.data === "download";
    file = await recordPrint(user, doc.id, via.data, (copy, tx) => moneyPdf(doc, copy, tx));
  } else {
    file = await letterOrCardPdf(doc);
  }
  return file ? pdfResponse(file.pdf, file.name, attach) : new NextResponse(null, { status: 404 });
}
