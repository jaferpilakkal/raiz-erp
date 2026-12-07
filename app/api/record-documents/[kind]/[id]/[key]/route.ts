import { eq } from "drizzle-orm";
import { z } from "zod";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { institutionOf } from "@/lib/db/review";
import { application, student } from "@/lib/db/schema";
import { enrolmentScope } from "@/lib/db/students";
import { signedUrl } from "@/lib/documents/read";
import { DOCUMENTS, docColumn } from "@/lib/validators/documents";

const params = z.object({
  kind: z.enum(["application", "enrolment"]),
  id: z.uuid(),
  key: z.enum(DOCUMENTS.map((d) => d.key)),
});

/**
 * GET one of a form's or a student's documents (screens 5 and 12, ADR-038): checked like the page that links it, then
 * a fresh signed URL of a minute, so a page left open still opens its PDFs. Unknown or out-of-scope is the same 404.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ kind: string; id: string; key: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const p = params.safeParse(await ctx.params);
  let path: string | null = null;
  if (p.success) {
    const column = docColumn(p.data.key);
    if (p.data.kind === "application") {
      const institutionId = await institutionOf(p.data.id);
      if (institutionId && authorize(user, "application.review", { institutionId }).ok)
        path =
          (await db().select({ path: application[column] }).from(application).where(eq(application.id, p.data.id)))[0]
            ?.path ?? null;
    } else {
      const scope = await enrolmentScope(p.data.id);
      if (scope && authorize(user, "student.unlock.details", { institutionId: scope.institutionId }).ok)
        path =
          (await db().select({ path: student[column] }).from(student).where(eq(student.id, scope.studentId)))[0]
            ?.path ?? null;
    }
  }
  const url = await signedUrl("documents", path, 60);
  if (!url) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(url, { headers: { "cache-control": "private, no-store" } });
}
