import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { today } from "@/lib/db/applications";
import { env } from "@/lib/env";
import { INVITATIONS, runJobs } from "@/lib/jobs";

const digest = (text: string) => createHash("sha256").update(text).digest();

/**
 * GET the daily run (ADR-047), called by Vercel with `CRON_SECRET`; `?job=invitations` runs that job alone, for a
 * caller that comes more often. Without the secret the answer is 401 and nothing runs.
 */
export async function GET(req: NextRequest) {
  const secret = env().CRON_SECRET;
  const sent = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(sent), digest(`Bearer ${secret}`)))
    return new NextResponse(null, { status: 401 });
  const job = req.nextUrl.searchParams.get("job");
  if (job !== null && job !== "invitations") return new NextResponse(null, { status: 400 });
  const failed = await runJobs(today(), job ? INVITATIONS : undefined);
  return NextResponse.json({ failed }, { status: failed.length ? 500 : 200 });
}
