// What runs by the clock (ADR-047, blueprint §5.1): every portal adds its functions to the daily list. Vercel may
// skip a run or make it twice, so each looks at what is still undone and is safe to run again.
import * as Sentry from "@sentry/nextjs";
import { askWaiting } from "@/lib/workflows/collection/online";
import { endLeavers } from "@/lib/workflows/hr/leaving";
import { sendQueued } from "@/lib/workflows/family/invitations";
import { sendMonthReminders } from "@/lib/workflows/family/reminders";
import { mailEndingPapers } from "@/lib/workflows/hr/expiry";
import { deleteOldPositions } from "@/lib/workflows/transport/positions";

type Job = (today: string) => Promise<void>;
/** The reminders of the 28th run by themselves, four times a day (`/api/cron/reminders`), not in the daily run. */
export const REMINDERS: Record<string, Job> = {
  "month reminders": async (today) => void (await sendMonthReminders(today)),
};
/** The invitations "Invite all" queued: can also run by itself (`/api/cron?job=invitations`). */
export const INVITATIONS: Record<string, Job> = {
  invitations: async () => void (await sendQueued()),
};
const JOBS: Record<string, Job> = {
  leavers: endLeavers,
  "staff documents": mailEndingPapers,
  "old bus positions": () => deleteOldPositions(),
  "online payments": () => askWaiting(),
  ...INVITATIONS, // last: a slow mailbox keeps no other job from running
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
