import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { staffInstitution } from "@/lib/db/hr/scope";
import { itsFiles, itsPerson } from "@/lib/db/hr/staff";
import { staffEmployment, staffFile, staffFileKind, staffMember } from "@/lib/db/schema";
import { signedUrl } from "@/lib/documents/read";

const params = z.object({ id: z.uuid(), kind: z.enum([...staffFileKind.enumValues, "photo"]) });

/**
 * GET a staff member's photo or one of their documents (H3), as the profile of this employment shows them: checked like
 * that profile, then a fresh
 * signed URL of a minute. Unknown or out-of-scope is the same 404.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string; kind: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const p = params.safeParse(await ctx.params);
  const institutionId = p.success ? await staffInstitution(p.data.id) : null;
  let url: string | null = null;
  if (p.success && institutionId && authorize(user, "hr.read", { institutionId }).ok) {
    const { id, kind } = p.data;
    const [found] =
      kind === "photo"
        ? await db()
            .select({ path: staffMember.photoPath })
            .from(staffEmployment)
            .innerJoin(staffMember, itsPerson)
            .where(eq(staffEmployment.id, id))
        : await db()
            .select({ path: staffFile.path })
            .from(staffEmployment)
            .innerJoin(staffFile, itsFiles)
            .where(and(eq(staffEmployment.id, id), eq(staffFile.kind, kind)));
    url = await signedUrl(kind === "photo" ? "photos" : "staff-files", found?.path ?? null, 60);
  }
  if (!url) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(url, { headers: { "cache-control": "private, no-store" } });
}
