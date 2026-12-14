import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { bookEntry } from "@/lib/db/schema";
import { signedUrl } from "@/lib/documents/read";

/**
 * GET the bill photo of an entry: for whoever keeps that institution's books, as a fresh signed URL of a minute.
 * Unknown, without a photo or another institution's is the same 404.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const id = z.uuid().safeParse((await ctx.params).id);
  const [entry] = id.success
    ? await db()
        .select({ institutionId: bookEntry.institutionId, path: bookEntry.billPath })
        .from(bookEntry)
        .where(eq(bookEntry.id, id.data))
    : [];
  const allowed = entry && authorize(user, "accounts.use", { institutionId: entry.institutionId }).ok;
  const url = allowed ? await signedUrl("documents", entry.path, 60) : null;
  if (!url) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(url, { headers: { "cache-control": "private, no-store" } });
}
