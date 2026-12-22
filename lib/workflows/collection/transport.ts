// The one writer of a frozen plan's transport lines (stage 3, decision 2; DR-68): Transportation decides the months and
// the area, Fee collection writes them here. Before approval screen 6 writes them, and `freezePlan` writes every line.
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { changeSummary } from "@/lib/applications/fee-plan";
import type { Tx } from "@/lib/db/client";
import { keptYear, keptYearColumns, loadPlan } from "@/lib/db/fee-plan";
import { feePlan, feePlanLine } from "@/lib/db/schema";
import { computeFeePlan } from "@/lib/fees";
import type { FeeYear } from "@/lib/fees/terms";
import { transportChange, type BusChange } from "@/lib/transport/change";

type Of = {
  feePlanId: string;
  institutionId: string;
  academicYearId: string;
  gradeId: string;
};

/** The plan, locked after its enrolment (the order `collectPayment` takes); null for one that is not frozen. */
export async function lockPlan(tx: Tx, feePlanId: string): Promise<FeeYear | null> {
  const [fp] = await tx
    .select({ frozenAt: feePlan.frozenAt, ...keptYearColumns })
    .from(feePlan)
    .where(eq(feePlan.id, feePlanId))
    .for("update");
  return fp?.frozenAt ? keptYear(fp) : null;
}

/** The plan's transport lines, those taken off too. */
export const busLines = (tx: Tx, feePlanId: string) =>
  tx
    .select()
    .from(feePlanLine)
    .where(and(eq(feePlanLine.feePlanId, feePlanId), eq(feePlanLine.kind, "transport")))
    .orderBy(asc(feePlanLine.sortOrder));

/**
 * The transport lines' half of a withdrawal (`keep`: the months still charged; the rest are remembered) and of a return
 * (`back`: of the remembered ones, those charged again). The other lines and the one version are Change status's.
 */
export async function moveForLeaving(tx: Tx, feePlanId: string, move: { keep: number } | { back: number }) {
  const bus = and(eq(feePlanLine.feePlanId, feePlanId), eq(feePlanLine.kind, "transport"));
  await ("keep" in move
    ? tx
        .update(feePlanLine)
        .set({
          monthMask: sql`${feePlanLine.monthMask} & ${move.keep}`,
          untickedMask: sql`${feePlanLine.monthMask} & ${~move.keep}`,
        })
        .where(bus)
    : tx
        .update(feePlanLine)
        .set({
          monthMask: sql`${feePlanLine.monthMask} | (${feePlanLine.untickedMask} & ${move.back})`,
          untickedMask: null,
        })
        .where(and(bus, isNotNull(feePlanLine.untickedMask))));
}

const priced = async (tx: Tx, e: Of) => {
  const facts = { ...e, admissionType: "new", transportOptIn: false, areaId: "" } as const; // a frozen plan reads none of them
  return computeFeePlan((await loadPlan(tx, facts, { structure: false })).input!);
};

/**
 * Writes the change; the caller holds the enrolment and the plan (`lockPlan`). It makes no version, note or letter: the
 * caller ends in one `recordPlanChange`, with `summary` in words. `moved` is empty when no month is billed otherwise; a
 * skipped month may still have gone to a new area's line.
 */
export async function setTransport(tx: Tx, e: Of, year: FeeYear, change: BusChange) {
  const rows = await busLines(tx, e.feePlanId);
  const lines = rows.map((r) => ({ ...r, areaId: r.areaId! }));
  const { lines: after, moved, difference } = transportChange(year, lines, change);
  const before = moved ? await priced(tx, e) : null;
  for (const l of after) {
    const row = lines.find((r) => r.areaId === l.areaId);
    if (!row) {
      const [{ last }] = await tx
        .select({ last: sql<number>`coalesce(max(${feePlanLine.sortOrder}), -1)::int` })
        .from(feePlanLine)
        .where(eq(feePlanLine.feePlanId, e.feePlanId));
      await tx.insert(feePlanLine).values({
        feePlanId: e.feePlanId,
        kind: "transport",
        areaId: l.areaId,
        label: "Transportation fee",
        chargeBasis: "monthly",
        amount: l.amount,
        standardAmount: l.amount,
        monthMask: l.monthMask,
        skippedMask: l.skippedMask,
        sortOrder: last + 1,
      });
    } else if (row.monthMask !== l.monthMask || row.isRemoved !== l.isRemoved || row.skippedMask !== l.skippedMask)
      await tx
        .update(feePlanLine)
        .set({ monthMask: l.monthMask, isRemoved: l.isRemoved, skippedMask: l.skippedMask })
        .where(eq(feePlanLine.id, row.id));
  }
  return { moved, difference, summary: before ? changeSummary(before, await priced(tx, e)) : "" };
}
