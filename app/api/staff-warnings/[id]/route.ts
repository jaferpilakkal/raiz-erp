import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { warningFile } from "@/lib/db/hr/appraisals";
import { signedUrl } from "@/lib/documents/read";

/** GET a warning's file (H11): for HR and for the person it was given to, by a fresh signed URL of a minute. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const { id } = await params;
  const w = z.uuid().safeParse(id).success ? await warningFile(id) : null;
  const may = w && (authorize(user, "hr.read", w).ok || (user.isActive && w.userId === user.id));
  const url = may ? await signedUrl("staff-files", w.path, 60) : null;
  if (!url) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(url, { headers: { "cache-control": "private, no-store" } });
}
