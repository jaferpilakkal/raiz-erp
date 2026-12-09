// Scheduling a mail from an action: after the response, so the member of staff is not kept waiting and the step is
// saved whatever the mail server does (plan M15 decision 3). While email is off nothing is scheduled.
import * as Sentry from "@sentry/nextjs";
import { after } from "next/server";
import { emailOn } from "@/lib/email/mailer";
import { sendEmail, type EmailJob } from "@/lib/workflows/email";

export function emailAfter(jobs: EmailJob | EmailJob[], by: { id: string } | null) {
  if (!emailOn()) return;
  after(async () => {
    // one after the other: a bulk approval's letters or a reminder run share the mailbox's limits
    // shortcut: a run longer than the function's time limit stops unsent (no row, "Send again" works); move to a queue if runs grow past ~200 mails
    for (const job of [jobs].flat()) await sendEmail(job, by).catch((e: unknown) => Sentry.captureException(e));
  });
}
