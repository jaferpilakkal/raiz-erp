import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getFamily } from "@/lib/auth/family";
import { db } from "@/lib/db/client";
import { documentWithScope, latestDocument } from "@/lib/db/documents";
import { familyYear } from "@/lib/db/family/children";
import { letterOrCardPdf, pdfResponse } from "@/lib/documents/response";

/**
 * GET a family's letter or card as a PDF: of a year in their scope, and only its latest version. Anything else, an
 * older version and a money document included, is the same 404. `?download=1` saves it.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const family = await getFamily();
  if (!family) return new NextResponse(null, { status: 401 });
  const { id } = await params;
  const d = z.uuid().safeParse(id).success ? await documentWithScope(id) : null;
  const year = d && (await familyYear(family, d.doc.enrolmentId));
  const latest = year && (await latestDocument(db(), year.enrolmentId, d.doc.kind));
  const file = latest && latest.id === d.doc.id ? await letterOrCardPdf(latest) : null;
  return file
    ? pdfResponse(file.pdf, file.name, req.nextUrl.searchParams.has("download"))
    : new NextResponse(null, { status: 404 });
}
