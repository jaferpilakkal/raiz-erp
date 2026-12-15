import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { today } from "@/lib/db/applications";
import { env } from "@/lib/env";
import { runJobs } from "@/lib/jobs";

const digest = (text: string) => createHash("sha256").update(text).digest();

/** GET the daily run (ADR-047), called by Vercel with `CRON_SECRET`. Without that secret the answer is 401 and nothing runs. */
export async function GET(req: NextRequest) {
  const secret = env().CRON_SECRET;
  const sent = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(sent), digest(`Bearer ${secret}`)))
    return new NextResponse(null, { status: 401 });
  const failed = await runJobs(today());
  return NextResponse.json({ failed }, { status: failed.length ? 500 : 200 });
}
