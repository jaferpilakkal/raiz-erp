import { and, eq, inArray, lt, or, sql } from "drizzle-orm";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { db } from "@/lib/db/client";
import { application, changeLog, discount, feePlan, feePlanLine } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";

export const RETENTION_MONTHS = 12;

/** The moment before which a rejection is old enough to purge: 12 calendar months before `now`. */
export function retentionCutoff(now: Date): Date {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - RETENTION_MONTHS);
  return cutoff;
}

/**
 * Retention (requirements §6 Q10 and Q20, answered by the owner at M9b): every application rejected more than 12
 * months before `now` is deleted with its photo, its fee plan (lines and discounts cascade) and every audit copy of
 * them. Run daily by the backup workflow after a successful backup (`scripts/ops/purge-rejected.ts`); copies in the
 * backups age out with them (8 weeks at most). Nothing else is touched: approved, open and recent rejected forms stay.
 */
export async function purgeRejected(now: Date): Promise<{ purged: number; photos: number }> {
  const due = and(eq(application.status, "rejected"), lt(application.decidedAt, retentionCutoff(now)));
  const rows = await db()
    .select({ id: application.id, photoPath: application.photoPath, feePlanId: application.feePlanId })
    .from(application)
    .where(due);
  if (!rows.length) return { purged: 0, photos: 0 };

  // Storage is outside the transaction, so the photos go first: if the rows then fail to go, the next run retries
  // them, and a photo already removed is no loss for a form that is being purged anyway.
  const photos = rows.flatMap((r) => (r.photoPath ? [r.photoPath] : []));
  if (photos.length) {
    const { error } = await supabaseAdmin().storage.from("photos").remove(photos);
    if (error) throw new Error(`retention: photos not removed (${error.message})`);
  }

  const ids = rows.map((r) => r.id);
  const planIds = rows.flatMap((r) => (r.feePlanId ? [r.feePlanId] : []));
  const purged = await withActor(null, "retention", async (tx) => {
    // The only transaction the audit log lets delete its rows (migration m9b_retention).
    await tx.execute(sql`select set_config('app.retention_purge', 'on', true)`);
    const lineIds = planIds.length
      ? (await tx.select({ id: feePlanLine.id }).from(feePlanLine).where(inArray(feePlanLine.feePlanId, planIds))).map(
          (r) => r.id,
        )
      : [];
    const discountIds = planIds.length
      ? (await tx.select({ id: discount.id }).from(discount).where(inArray(discount.feePlanId, planIds))).map(
          (r) => r.id,
        )
      : [];
    const gone = await tx
      .delete(application)
      .where(and(inArray(application.id, ids), due))
      .returning({ id: application.id });
    if (planIds.length) await tx.delete(feePlan).where(inArray(feePlan.id, planIds));
    const copiesOf = (table: string, rowIds: string[]) =>
      rowIds.length ? [and(eq(changeLog.tableName, table), inArray(changeLog.rowId, rowIds))] : [];
    await tx
      .delete(changeLog)
      .where(
        or(
          ...copiesOf("application", ids),
          ...copiesOf("fee_plan", planIds),
          ...copiesOf("fee_plan_line", lineIds),
          ...copiesOf("discount", discountIds),
        ),
      );
    return gone.length;
  });
  return { purged, photos: photos.length };
}
