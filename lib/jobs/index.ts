// What runs by the clock (ADR-047, blueprint §5.1): every portal adds its functions to the daily list. Vercel may
// skip a run or make it twice, so each looks at what is still undone and is safe to run again.
import * as Sentry from "@sentry/nextjs";
import { askWaiting } from "@/lib/workflows/collection/online";
import { sendCertificates } from "@/lib/workflows/certificates";
import { endLeavers } from "@/lib/workflows/hr/leaving";
import { sendQueued } from "@/lib/workflows/family/invitations";
import { sendMonthReminders } from "@/lib/workflows/family/reminders";
import { mailEndingPapers } from "@/lib/workflows/hr/expiry";
import { openDue, sendLetters, sendOpenings, sendReminders } from "@/lib/workflows/reregistration";
import { deleteOldPositions } from "@/lib/workflows/transport/positions";
import { closeYears, moveHomes } from "@/lib/workflows/year-end";

type Job = (today: string) => Promise<void>;
/** The reminders of the 28th run by themselves, four times a day (`/api/cron/reminders`), not in the daily run. */
export const REMINDERS: Record<string, Job> = {
  "month reminders": async (today) => void (await sendMonthReminders(today)),
};
/**
 * The one queue of mail, 40 in all a run (stage 5, decision 8): the invitations "Invite all" queued first, since a family
 * without a login cannot answer, then re-registration's: the question, the letters of what was approved among many, the
 * leaving certificates whose child owes nothing by now, the reminders. One that fails keeps none of the others from its turn. It also runs by itself,
 * once an hour (`/api/cron/invitations`).
 */
export const INVITATIONS: Record<string, Job> = {
  invitations: async () => {
    const run = { left: 40 };
    const failed: unknown[] = [];
    for (const send of [sendQueued, sendOpenings, sendLetters, sendCertificates, sendReminders])
      await send(run).catch((e: unknown) => failed.push(e));
    if (failed.length) throw failed[0];
  },
};
const JOBS: Record<string, Job> = {
  leavers: endLeavers,
  "staff documents": mailEndingPapers,
  "old bus positions": () => deleteOldPositions(),
  "online payments": () => askWaiting(),
  "year end": closeYears, // before whoever reads the new year
  "new homes": moveHomes,
  "re-registration": openDue, // before the mails it queues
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
