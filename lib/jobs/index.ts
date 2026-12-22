// What runs once a day by the clock (ADR-047, blueprint §5.1): every portal adds its functions to this list. Vercel may
// skip a run or make it twice, so each looks at what is still undone and is safe to run again.
import * as Sentry from "@sentry/nextjs";
import { endLeavers } from "@/lib/workflows/hr/leaving";
import { mailEndingPapers } from "@/lib/workflows/hr/expiry";
import { deleteOldPositions } from "@/lib/workflows/transport/positions";

type Job = (today: string) => Promise<void>;
const JOBS: Record<string, Job> = {
  leavers: endLeavers,
  "staff documents": mailEndingPapers,
  "old bus positions": () => deleteOldPositions(),
};

/** Runs them one after the other and names the ones that failed: one failing never stops the others. */
export async function runJobs(today: string, jobs = JOBS): Promise<string[]> {
  const failed: string[] = [];
  for (const [name, job] of Object.entries(jobs))
    await job(today).catch((e: unknown) => {
      Sentry.captureException(e);
      failed.push(name);
    });
  return failed;
}
