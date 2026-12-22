import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { remarkFile } from "@/lib/db/teachers/remarks";
import { signedUrl } from "@/lib/documents/read";

/** GET a remark's file (T3, T11): for whoever manages the teachers there and for the teacher it is about. */
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const { kind, id } = await params;
  const r = kind === "remark" && z.uuid().safeParse(id).success ? await remarkFile(id) : null;
  const may = r && (authorize(user, "teachers.manage", r).ok || (user.isActive && r.userId === user.id));
  const url = may ? await signedUrl("teachers", r.path, 60) : null;
  if (!url) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(url, { headers: { "cache-control": "private, no-store" } });
}
