// A student's fee plan rows ↔ the fee engine (ADR-006, data-model §3 Fees). Pure: no I/O, so it is unit-tested.
import {
  computeFeePlan,
  type AdmissionType,
  type FeePlan,
  type ChargeBasis,
  type Discount,
  type FeeInput,
  type FeeLine,
  type FeeStructure,
  type PlanDiff,
} from "@/lib/fees";

/** A fee_plan_line row as the plan reads it (transport rows carry their area's name). */
export type PlanRow = {
  id: string;
  kind: FeeLine["kind"];
  feeTypeId: string | null;
  label: string;
  chargeBasis: FeeLine["basis"];
  amount: number;
  standardAmount: number | null;
  isOverridden: boolean;
  isRemoved: boolean;
  sortOrder: number;
  areaName: string | null;
};

export type Plan = { frozen: boolean; admissionType: AdmissionType; rows: PlanRow[]; discounts: Discount[] };
export type Live = { structure: FeeStructure; transport: { area: string; monthly: number } | null };
/** A line of the plan, removed ones included, so the ✕ can be taken back. */
export type CandidateLine = FeeLine & { removed: boolean };

/** The engine's key for a row: "tuition", "transport", the fee type's id, or the one-off row's own id. */
export const lineKey = (r: Pick<PlanRow, "id" | "kind" | "feeTypeId">) =>
  r.kind === "fee_type" ? r.feeTypeId! : r.kind === "adhoc" ? r.id : r.kind;

const bySort = (a: PlanRow, b: PlanRow) => a.sortOrder - b.sortOrder;

/** The officer's changes as the engine takes them. */
export function diffOf(rows: PlanRow[]): Required<Omit<PlanDiff, "months" | "terms">> {
  return {
    overrides: Object.fromEntries(
      rows.filter((r) => r.isOverridden && r.kind !== "adhoc").map((r) => [lineKey(r), r.amount]),
    ),
    removed: rows.filter((r) => r.isRemoved).map(lineKey),
    added: rows
      .filter((r) => r.kind === "adhoc" && !r.isRemoved)
      .sort(bySort)
      .map((r) => ({ key: r.id, label: r.label, basis: r.chargeBasis as ChargeBasis, amount: r.amount })),
  };
}

/** A frozen plan's own structure: the standard amounts written at approval. It never reads the masters again. */
function frozenBase(rows: PlanRow[]): Live {
  const std = (r: PlanRow | undefined) => (r ? (r.standardAmount ?? r.amount) : 0);
  const tuition = std(rows.find((r) => r.kind === "tuition"));
  const transport = rows.find((r) => r.kind === "transport");
  return {
    structure: {
      tuition: { annualNew: tuition, annualRereg: tuition },
      feeTypes: rows
        .filter((r) => r.kind === "fee_type")
        .sort(bySort)
        .map((r) => ({
          key: r.feeTypeId!,
          label: r.label,
          basis: r.chargeBasis as ChargeBasis,
          appliesTo: "all_in_grade",
          amount: std(r),
        })),
    },
    transport: transport ? { area: transport.areaName ?? "", monthly: std(transport) } : null,
  };
}

/** Before approval: the live structure ⊕ the plan's rows. After: the frozen rows alone. */
export function feeInput(plan: Plan, live: Live | null): FeeInput {
  const base = plan.frozen ? frozenBase(plan.rows) : live;
  if (!base) throw new Error("An unfrozen plan needs the fee structure");
  return { ...base, admissionType: plan.admissionType, diff: diffOf(plan.rows), discounts: plan.discounts };
}

export function withRemoved(input: FeeInput): CandidateLine[] {
  const removed = new Set(input.diff?.removed);
  return computeFeePlan({ ...input, diff: { ...input.diff, removed: [] } }).lines.map((l) => ({
    ...l,
    removed: removed.has(l.key),
  }));
}

/** Every line as a row, for the approval's freeze (data-model §6: "materialise"). */
export function freezeRows(lines: CandidateLine[]) {
  return lines.map((l, i) => ({
    kind: l.kind,
    feeTypeId: l.kind === "fee_type" ? l.key : null,
    areaName: l.area ?? null,
    label: l.label,
    chargeBasis: l.basis,
    term: l.basis === "one_time" ? 1 : null, // M11 task 4 replaces this with the join's ticks
    amount: l.amount,
    standardAmount: l.standardAmount,
    // after the freeze "overridden" means amount ≠ standard (a selected fee type at its own amount is not)
    isOverridden: l.standardAmount !== null && l.amount !== l.standardAmount,
    isRemoved: l.removed,
    sortOrder: i,
  }));
}

export type LineState = { key: string; amount: number; removed: boolean };

/**
 * The lines an officer changed: a typed amount that differs from the one shown, or a flipped ✕. An untouched box is
 * not a change, so a line keeps following the structure even if the structure moved while the page was open.
 */
export function changedLines(
  lines: CandidateLine[],
  input: { amount: Record<string, number>; shown: Record<string, number>; remove: string[] },
): LineState[] {
  const out: LineState[] = [];
  for (const l of lines) {
    if (!Object.hasOwn(input.amount, l.key)) continue;
    const typed = input.amount[l.key];
    const amountChanged = typed !== (Object.hasOwn(input.shown, l.key) ? input.shown[l.key] : l.amount);
    const removed = l.kind !== "tuition" && input.remove.includes(l.key);
    if (amountChanged || removed !== l.removed)
      out.push({ key: l.key, amount: amountChanged ? typed : l.amount, removed });
  }
  return out;
}

/**
 * The row a line needs. Before approval a line back at its standard amount needs none (it follows the structure),
 * except a `selected` fee type, which is in the plan only while it has a row. After approval every line keeps its row.
 */
export function rowTarget(line: CandidateLine, s: LineState, frozen: boolean) {
  const keepsRow = line.kind === "fee_type" && line.added && !frozen; // a selected fee type
  const isOverridden = keepsRow || s.amount !== line.standardAmount;
  if (!frozen && !isOverridden && !s.removed) return null;
  return { amount: s.amount, isOverridden, isRemoved: s.removed };
}

/**
 * A grade or type corrected after approval (Option A, ADR-023): the sheet's figures for the corrected grade and type,
 * with the officer's choices kept: which lines are ✕, which selected fee types the student takes, the one-off lines and
 * the discounts. An amount set by hand on a grade line goes back to the sheet's. Transport is priced by area, not
 * grade, so it stays as frozen.
 */
export function repriceInput(
  rows: PlanRow[],
  discounts: Discount[],
  structure: FeeStructure,
  admissionType: AdmissionType,
): FeeInput {
  const old = diffOf(rows);
  const selected = new Map(structure.feeTypes.filter((f) => f.appliesTo === "selected").map((f) => [f.key, f.amount]));
  const overrides: Record<string, number> = {};
  for (const r of rows)
    if (r.kind === "fee_type" && selected.has(r.feeTypeId!)) overrides[r.feeTypeId!] = selected.get(r.feeTypeId!)!;
  if (Object.hasOwn(old.overrides, "transport")) overrides.transport = old.overrides.transport;
  return {
    structure,
    admissionType,
    transport: frozenBase(rows).transport,
    diff: { overrides, removed: old.removed, added: old.added },
    discounts,
  };
}

/** What a re-price changes, for the officer to check before it is saved: the lines that move, and the yearly totals. */
export function repriceChanges(before: FeePlan, after: FeePlan) {
  const was = new Map(before.lines.map((l) => [l.key, l]));
  const now = new Map(after.lines.map((l) => [l.key, l]));
  const hand = (l: FeeLine | undefined) => !!l && l.standardAmount !== null && l.amount !== l.standardAmount;
  const lines = [...new Set([...now.keys(), ...was.keys()])].flatMap((key) => {
    const b = was.get(key);
    const a = now.get(key);
    const byHand = hand(b) && !hand(a); // a figure set by hand, now the sheet's
    if (b?.annual === a?.annual && !byHand) return [];
    return [{ key, label: (a ?? b)!.label, before: b?.annual ?? null, after: a?.annual ?? null, byHand }];
  });
  const yearly = after.yearly.map((y, i) => ({ when: y.when, before: before.yearly[i].total, after: y.total }));
  return { lines, yearly };
}
export type RepriceChanges = ReturnType<typeof repriceChanges>;

/**
 * Everything the letter would print from a plan: its particulars and discount lines, the tuition terms and the yearly
 * totals. Screen 6 posts it with Approve; approval refuses when the plan now gives another one (ADR-017), so a fee
 * moved between lines is caught even when the year total stays the same.
 */
export const feeFingerprint = (p: FeePlan) =>
  JSON.stringify([p.letter.map((l) => [l.label, l.value]), p.tuition.terms, p.yearly.map((y) => y.total)]);
