// Keeps the enrolment's transport facts in step with its plan (decision 3). Fee collection's save calls it, because
// `enrolment` is not one of the tables collection writes.
import { eq, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { enrolment, feePlanLine } from "@/lib/db/schema";
import type { FeeYear } from "@/lib/fees/terms";
import { transportFacts, type TransportLine } from "@/lib/transport/facts";

/**
 * The caller holds the enrolment and then its plan locked, and has written the lines; `before` are the lines as they
 * were. The area moves only when the area ridden last does: screen 12 may have set another since.
 */
export async function keepTransportFacts(
  tx: Tx,
  e: { id: string; feePlanId: string },
  year: FeeYear,
  before: TransportLine[],
) {
  const facts = transportFacts(year, await tx.select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e.feePlanId)));
  if (!facts) return;
  const { areaId, ...rest } = facts;
  const same = transportFacts(year, before)?.areaId === areaId;
  await tx
    .update(enrolment)
    .set({ ...rest, areaId: same ? sql`coalesce(${enrolment.areaId}, ${areaId})` : areaId })
    .where(eq(enrolment.id, e.id));
}
