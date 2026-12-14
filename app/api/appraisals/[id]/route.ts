import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { appraisalOf } from "@/lib/db/hr/appraisals";
import { appraisalFileName } from "@/lib/documents/appraisal";
import { appraisalPdf } from "@/lib/documents/read";
import { fills } from "@/lib/hr/appraisal";

/**
 * GET a finished appraisal as a PDF (H10): for HR, for whoever fills in such a person's, and for the person. Anything
 * else is the same 404.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const { id } = await params;
  const a = z.uuid().safeParse(id).success ? await appraisalOf(id) : null;
  const may = a && (authorize(user, "hr.read", a).ok || fills(user, a) || (user.isActive && a.userId === user.id));
  if (!may || !a.snapshot) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(await appraisalPdf(a.snapshot)), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${appraisalFileName(a.snapshot)}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
