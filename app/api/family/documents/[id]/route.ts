import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getFamily } from "@/lib/auth/family";
import { db } from "@/lib/db/client";
import { documentWithScope, latestDocument } from "@/lib/db/documents";
import { familyYear, opensDocument } from "@/lib/db/family/children";
import { MONEY_KINDS } from "@/lib/documents/read";
import { headNotAllowed, letterOrCardPdf, moneyResponse, pdfResponse } from "@/lib/documents/response";

export const HEAD = headNotAllowed;

/**
 * GET a family's document as a PDF, of a year in their scope: a letter or card only in its latest version, saved with
 * `?download=1`; a receipt, credit note or refund letter as the office serves it, each serve recorded. Anything else is
 * the same 404.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const family = await getFamily();
  if (!family) return new NextResponse(null, { status: 401 });
  const { id } = await params;
  const d = z.uuid().safeParse(id).success ? await documentWithScope(id) : null;
  const year = d && (await familyYear(family, d.doc.enrolmentId));
  if (year && MONEY_KINDS.includes(d.doc.kind)) return moneyResponse(req, family, d.doc);
  const latest = year && opensDocument(year, d.doc.kind) && (await latestDocument(db(), year.enrolmentId, d.doc.kind));
  const file = latest && latest.id === d.doc.id ? await letterOrCardPdf(latest) : null;
  return file
    ? pdfResponse(file.pdf, file.name, req.nextUrl.searchParams.has("download"))
    : new NextResponse(null, { status: 404 });
}
