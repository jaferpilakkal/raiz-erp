// The daily mail to an institution's HR (remaining-portals §3.7): the documents and contracts that have reached a step
// since the last run, 60 days before they end, 30 before, and once they are over.
import { inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { endingPapers } from "@/lib/db/hr/needs";
import { institution, staffExpiryMail } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { expiryStep } from "@/lib/hr/expiry";
import { endingNeeds } from "@/lib/hr/needs";
import { sendEmail } from "@/lib/workflows/email";

/** What was told is written down only once the mail went, so a failed one is tried again the next day. */
// shortcut: two runs at the same moment could both send; claim the rows first if Vercel ever does that
export async function mailEndingPapers(day: string) {
  for (const { id } of await db().select({ id: institution.id }).from(institution)) {
    const ending = await endingPapers(id, day);
    if (!ending.length) continue;
    const told = await db()
      .select()
      .from(staffExpiryMail)
      .where(inArray(staffExpiryMail.employmentId, [...new Set(ending.map((e) => e.employmentId))])); // prettier-ignore
    const fresh = ending
      .map((e) => ({ ...e, step: expiryStep(day, e.on)! }))
      .filter((e) => !told.some((t) => t.employmentId === e.employmentId && t.paper === e.paper && t.endsOn === e.on && t.step === e.step)); // prettier-ignore
    if (!fresh.length) continue;
    const lines = endingNeeds(fresh, day).map((n) => `${n.text}.`);
    const mail = await sendEmail({ kind: "staff_expiry", institutionId: id, lines }, null);
    if (mail.state !== "sent") continue;
    const rows = fresh.map((e) => ({ employmentId: e.employmentId, paper: e.paper, endsOn: e.on, step: e.step }));
    await withActor(null, "email", (tx) => tx.insert(staffExpiryMail).values(rows).onConflictDoNothing());
  }
}
