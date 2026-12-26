import { NextResponse, type NextRequest } from "next/server";
import { today } from "@/lib/db/applications";
import { runJobs } from "@/lib/jobs";
import { fromCron } from "@/lib/jobs/secret";

/** GET the daily run (ADR-047), called by Vercel with `CRON_SECRET`. Without the secret the answer is 401 and nothing runs. */
export async function GET(req: NextRequest) {
  if (!fromCron(req)) return new NextResponse(null, { status: 401 });
  const failed = await runJobs(today());
  return NextResponse.json({ failed }, { status: failed.length ? 500 : 200 });
}
