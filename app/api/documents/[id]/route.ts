import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import type { LetterSnapshot } from "@/lib/documents/letter";
import { letterFileName, letterPdf, readDocument } from "@/lib/documents/read";

/**
 * GET a document version as a PDF (ADR-008): signed-in staff with `document.read` in the enrolment's institution.
 * A malformed, unknown or out-of-scope id is the same 404. `?download=1` saves it; otherwise it opens (Print).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const doc = await readDocument(user, (await params).id);
  if (!doc || doc.kind !== "admission_letter") return new NextResponse(null, { status: 404 });
  const snap = doc.snapshot as LetterSnapshot;
  const pdf = await letterPdf(snap, doc.templateVersion);
  const disposition = req.nextUrl.searchParams.has("download") ? "attachment" : "inline";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${disposition}; filename="${letterFileName(snap, doc.version)}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
