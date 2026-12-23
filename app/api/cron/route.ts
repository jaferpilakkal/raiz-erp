import { NextResponse, type NextRequest } from "next/server";
import { today } from "@/lib/db/applications";
import { INVITATIONS, runJobs } from "@/lib/jobs";
import { fromCron } from "@/lib/jobs/secret";

/**
 * GET the daily run (ADR-047), called by Vercel with `CRON_SECRET`; `?job=invitations` runs that job alone, for a
 * caller that comes more often. Without the secret the answer is 401 and nothing runs.
 */
export async function GET(req: NextRequest) {
  if (!fromCron(req)) return new NextResponse(null, { status: 401 });
  const job = req.nextUrl.searchParams.get("job");
  if (job !== null && job !== "invitations") return new NextResponse(null, { status: 400 });
  const failed = await runJobs(today(), job ? INVITATIONS : undefined);
  return NextResponse.json({ failed }, { status: failed.length ? 500 : 200 });
}
