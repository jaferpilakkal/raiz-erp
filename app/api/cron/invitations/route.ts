import { NextResponse, type NextRequest } from "next/server";
import { today } from "@/lib/db/applications";
import { INVITATIONS, runJobs } from "@/lib/jobs";
import { fromCron } from "@/lib/jobs/secret";

/** The longest a request may run: 40 mails through a slow mailbox. */
export const maxDuration = 300;

/**
 * GET the next 40 of the queue of mail, on their own: "Invite all" and re-registration's. `vercel.json` calls it in every
 * hour but the daily run's, which ends with a batch itself. It takes no parameter.
 */
export async function GET(req: NextRequest) {
  if (!fromCron(req)) return new NextResponse(null, { status: 401 });
  if (req.nextUrl.search) return new NextResponse(null, { status: 400 });
  const failed = await runJobs(today(), INVITATIONS);
  return NextResponse.json({ failed }, { status: failed.length ? 500 : 200 });
}
