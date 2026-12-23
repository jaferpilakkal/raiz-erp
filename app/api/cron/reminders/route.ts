import { NextResponse, type NextRequest } from "next/server";
import { today } from "@/lib/db/applications";
import { REMINDERS, runJobs } from "@/lib/jobs";
import { fromCron } from "@/lib/jobs/secret";

/** The longest a request may run; the job stops sending at 240 s. */
export const maxDuration = 300;

/**
 * GET the reminders of the 28th, on their own: they take longer than the daily run can spare, and February has one day
 * to send them in. `vercel.json` calls it four times a day from the 28th. It takes no parameter.
 */
export async function GET(req: NextRequest) {
  if (!fromCron(req)) return new NextResponse(null, { status: 401 });
  if (req.nextUrl.search) return new NextResponse(null, { status: 400 });
  const failed = await runJobs(today(), REMINDERS);
  return NextResponse.json({ failed }, { status: failed.length ? 500 : 200 });
}
