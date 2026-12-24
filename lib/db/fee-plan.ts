import { asc, eq, getTableColumns } from "drizzle-orm";
import { feeInput, withRemoved, type Live, type PlanRow } from "@/lib/applications/fee-plan";
import { withSibling } from "@/lib/applications/rereg";
import { computeFeePlan } from "@/lib/fees";
import { joinTicks, type FeeYear } from "@/lib/fees/terms";
import { db, type Db, type Tx } from "./client";
import { loadFeeStructure, loadTransport, NoTuitionRate } from "./fee-structure";
import { academicYear, area, discount, feePlan, feePlanLine } from "./schema";

type Exec = Db | Tx;
/** A plan line as the engine mapping reads it, and a stored discount as the engine takes it (one definition each). */
export const planLineColumns = { ...getTableColumns(feePlanLine), areaName: area.name };
export const engineDiscount = (d: typeof discount.$inferSelect) => ({
  kind: d.kind,
  name: d.name,
  percent: d.percent,
  flat: d.flatAmount,
});

/** The year as the fees read it: an institution's own, and the one an approved plan keeps (ADR-050). */
export const feeYearColumns = { startDate: academicYear.startDate, termMonths: academicYear.termMonths };
export const keptYearColumns = { monthsFrom: feePlan.monthsFrom, termMonths: feePlan.termMonths };
export const keptYear = (p: Pick<typeof feePlan.$inferSelect, "monthsFrom" | "termMonths">): FeeYear => ({
  startDate: p.monthsFrom!, // every frozen plan has both (check fee_plan_frozen_year)
  termMonths: p.termMonths!,
});
export async function feeYear(exec: Exec, academicYearId: string): Promise<FeeYear> {
  const [y] = await exec.select(feeYearColumns).from(academicYear).where(eq(academicYear.id, academicYearId));
  if (!y) throw new Error("No such academic year");
  return y;
}

/** What pricing a form needs from it. */
export type PlanFacts = {
  feePlanId: string | null;
  institutionId: string;
  academicYearId: string;
  gradeId: string;
  admissionType: "new" | "re_registration";
  transportOptIn: boolean;
  areaId: string;
  /** The confirmed admission date: an unfrozen plan's ticks follow it and the year's start (plan M11 decision 3). */
  admissionDate?: string | null;
};

/** The structure a form is priced from; null when its grade has no tuition rate this year (masters not set up). */
async function liveFor(exec: Exec, f: PlanFacts): Promise<Live | null> {
  try {
    const structure = await loadFeeStructure(f.institutionId, f.academicYearId, f.gradeId, exec);
    const transport = f.transportOptIn ? await loadTransport(f.institutionId, f.academicYearId, f.areaId, exec) : null;
    return { structure, transport };
  } catch (e) {
    if (e instanceof NoTuitionRate) return null;
    throw e;
  }
}

/**
 * A form's fee plan as stored (no row before the first change), the live structure, and the engine's input. Before
 * approval the plan is structure ⊕ rows; after, the frozen rows alone (ADR-006). `input` is null when an unfrozen plan
 * has no structure to follow.
 */
export async function loadPlan(exec: Exec, f: PlanFacts, opts: { structure?: boolean } = {}) {
  const [plan] = f.feePlanId ? await exec.select().from(feePlan).where(eq(feePlan.id, f.feePlanId)) : [];
  const rows: PlanRow[] = plan
    ? await exec
        .select(planLineColumns)
        .from(feePlanLine)
        .leftJoin(area, eq(area.id, feePlanLine.areaId))
        .where(eq(feePlanLine.feePlanId, plan.id))
        .orderBy(asc(feePlanLine.sortOrder))
    : [];
  const discounts = plan
    ? await exec.select().from(discount).where(eq(discount.feePlanId, plan.id)).orderBy(asc(discount.kind))
    : [];
  const frozen = !!plan?.frozenAt;
  // a frozen plan still offers the structure's selected fee types to add; the letter does not need them
  const live = frozen && opts.structure === false ? null : await liveFor(exec, f);
  const year = frozen ? keptYear(plan) : await feeYear(exec, f.academicYearId);
  const input =
    frozen || live
      ? feeInput(
          {
            frozen,
            year,
            admissionType: frozen ? plan.admissionType : f.admissionType,
            rows,
            discounts: discounts.map(engineDiscount),
          },
          live,
          // while no date is confirmed, every month and Term 1
          f.admissionDate ? joinTicks(f.admissionDate, year) : undefined,
        )
      : null;
  return { plan: plan ?? null, year, rows, discounts, live, input };
}

/**
 * The year's total each form's letter would print, by application id; null without a fee structure. Forms with no saved
 * plan that are priced alike are loaded once, so a long list stays at a few queries.
 * shortcut: a form with a plan of its own is read by itself; read them together if a list of hundreds gets slow.
 */
export async function yearTotals(
  rows: (PlanFacts & {
    id: string;
    siblingClaimed: boolean;
    siblingVerdict: "verified" | "not_eligible" | null;
    siblingWaits: boolean;
  })[],
) {
  const loaded = new Map<string, ReturnType<typeof loadPlan>>();
  const load = (r: PlanFacts) => {
    const key =
      r.feePlanId ??
      JSON.stringify([
        r.institutionId,
        r.academicYearId,
        r.gradeId,
        r.admissionType,
        r.transportOptIn && r.areaId,
        r.admissionDate,
      ]);
    if (!loaded.has(key)) loaded.set(key, loadPlan(db(), r));
    return loaded.get(key)!;
  };
  return new Map(
    await Promise.all(
      rows.map(async (r) => {
        const { input } = await load(r);
        // the list shows the 10% that waits on a brother's or sister's own answer, so the total has it
        const waits = r.siblingWaits && r.siblingClaimed && r.siblingVerdict === null;
        const total = input ? computeFeePlan(waits ? withSibling(input) : input).totals.year : null;
        return [r.id, total] as const;
      }),
    ),
  );
}

/** Screen 6: the plan as the engine computes it, every line for the switch (removed ones too), and what can be added. */
export async function getFeeView(f: PlanFacts) {
  const p = await loadPlan(db(), f);
  if (!p.input) return { ...p, result: null, lines: [], addable: [] };
  const lines = withRemoved(p.input);
  const inPlan = new Set(lines.map((l) => l.key));
  return {
    ...p,
    result: computeFeePlan(p.input),
    lines,
    addable: (p.live?.structure.feeTypes ?? []).filter((t) => t.appliesTo === "selected" && !inPlan.has(t.key)),
  };
}
export type FeeView = Awaited<ReturnType<typeof getFeeView>>;
