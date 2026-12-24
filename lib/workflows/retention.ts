import { and, eq, inArray, lt, or, sql } from "drizzle-orm";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { db } from "@/lib/db/client";
import { application, changeLog, feePlan } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { purgeFormEmails } from "./email";
import { letGoOfForms } from "./reregistration";

export const RETENTION_MONTHS = 12;

/** The moment before which a rejection is old enough to purge: 12 calendar months before `now`. */
export function retentionCutoff(now: Date): Date {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - RETENTION_MONTHS);
  return cutoff;
}

/**
 * Retention (requirements §6 Q10 and Q20, answered by the owner at M9b): every application rejected more than 12
 * months before `now` is deleted with its photo, its documents (ADR-038), its fee plan (lines and discounts cascade) and every audit copy of
 * them. Run daily by the backup workflow after a successful backup (`scripts/ops/purge-rejected.ts`); copies in the
 * backups age out with them (8 weeks at most). Nothing else is touched: approved, open and recent rejected forms stay.
 */
export async function purgeRejected(
  now: Date,
  batch = BATCH,
): Promise<{ purged: number; photos: number; documents: number }> {
  const total = { purged: 0, photos: 0, documents: 0 };
  for (;;) {
    const r = await purgeBatch(now, batch);
    total.purged += r.purged;
    total.photos += r.photos;
    total.documents += r.documents;
    if (r.found < batch) return total;
  }
}

/**
 * Storage removes at most 1,000 objects per call, so a backlog (a long stop) is purged 1,000 forms at a time; a batch's
 * documents (four a form at most) go 1,000 per call too.
 */
const BATCH = 1000;

async function purgeBatch(now: Date, batch: number) {
  const due = and(eq(application.status, "rejected"), lt(application.decidedAt, retentionCutoff(now)));
  const rows = await db()
    .select({
      id: application.id,
      photoPath: application.photoPath,
      feePlanId: application.feePlanId,
      emiratesId: application.emiratesIdDocPath,
      sponsorEmiratesId: application.sponsorEmiratesIdDocPath,
      passport: application.passportDocPath,
      other: application.otherDocPath,
    })
    .from(application)
    .where(due)
    .orderBy(application.decidedAt)
    .limit(batch);
  if (!rows.length) return { found: 0, purged: 0, photos: 0, documents: 0 };

  // Storage is outside the transaction, so the photos go first: if the rows then fail to go, the next run retries
  // them, and a photo already removed is no loss for a form that is being purged anyway.
  const photos = rows.flatMap((r) => (r.photoPath ? [r.photoPath] : []));
  if (photos.length) {
    const { error } = await supabaseAdmin().storage.from("photos").remove(photos);
    if (error) throw new Error(`retention: photos not removed (${error.message})`);
  }
  const docs = rows.flatMap((r) => [r.emiratesId, r.sponsorEmiratesId, r.passport, r.other].filter((p) => p !== null));
  for (let i = 0; i < docs.length; i += 1000) {
    const { error } = await supabaseAdmin()
      .storage.from("documents")
      .remove(docs.slice(i, i + 1000));
    if (error) throw new Error(`retention: documents not removed (${error.message})`);
  }

  const ids = rows.map((r) => r.id);
  const planIds = rows.flatMap((r) => (r.feePlanId ? [r.feePlanId] : []));
  const purged = await withActor(null, "retention", async (tx) => {
    // The only transaction the audit log lets delete its rows (migration m9b_retention).
    await tx.execute(sql`select set_config('app.retention_purge', 'on', true)`);
    const mails = await purgeFormEmails(tx, ids); // before the forms they name
    await letGoOfForms(tx, ids);
    const gone = await tx
      .delete(application)
      .where(and(inArray(application.id, ids), due))
      .returning({ id: application.id });
    if (planIds.length) await tx.delete(feePlan).where(inArray(feePlan.id, planIds));
    // The audit copies last: the trigger lets one go only once the form it was about is gone (migration s1_guards).
    // Lines and discounts by the plan they belonged to, so rows removed before the rejection go too.
    const ofPlan = sql<string>`coalesce(${changeLog.new} ->> 'fee_plan_id', ${changeLog.old} ->> 'fee_plan_id')`;
    await tx
      .delete(changeLog)
      .where(
        or(
          and(eq(changeLog.tableName, "application"), inArray(changeLog.rowId, ids)),
          ...(mails.length ? [and(eq(changeLog.tableName, "email_send"), inArray(changeLog.rowId, mails))] : []),
          ...(planIds.length
            ? [
                and(eq(changeLog.tableName, "fee_plan"), inArray(changeLog.rowId, planIds)),
                and(inArray(changeLog.tableName, ["fee_plan_line", "discount"]), inArray(ofPlan, planIds)),
              ]
            : []),
        ),
      );
    return gone.length;
  });
  return { found: rows.length, purged, photos: photos.length, documents: docs.length };
}
