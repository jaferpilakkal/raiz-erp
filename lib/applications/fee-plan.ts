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
import { monthFigures, moveJoin, type Term } from "@/lib/fees/terms";
import { formatAed } from "@/lib/format";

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
  areaId: string | null;
  /** Ticked months (bit 0 = April … bit 9 = March); read only from a frozen plan. */
  monthMask: number;
  /** The term of a one-time line; read only from a frozen plan. */
  term: number | null;
};

export type Plan = { frozen: boolean; admissionType: AdmissionType; rows: PlanRow[]; discounts: Discount[] };
export type Live = { structure: FeeStructure; transport: { area: string; monthly: number } | null };
/** A line of the plan, removed ones included, so the ✕ can be taken back. */
export type CandidateLine = FeeLine & { removed: boolean };

const bySort = (a: PlanRow, b: PlanRow) => a.sortOrder - b.sortOrder;

/**
 * The engine's key for a row: "tuition", the fee type's id, the one-off row's own id, "transport" for the plan's first
 * transport row and "transport:<areaId>" for each later area (plan M13 decision 1).
 */
export const lineKey = (r: Pick<PlanRow, "id" | "kind" | "feeTypeId" | "areaId" | "sortOrder">, rows: PlanRow[]) =>
  r.kind === "fee_type"
    ? r.feeTypeId!
    : r.kind === "adhoc"
      ? r.id
      : r.kind === "transport" && r.id !== rows.filter((x) => x.kind === "transport").sort(bySort)[0].id
        ? `transport:${r.areaId}`
        : r.kind;

/** The officer's changes as the engine takes them; a frozen plan's rows also carry their ticks and terms. */
export function diffOf(rows: PlanRow[], frozen = false): PlanDiff & Required<Omit<PlanDiff, "months" | "terms">> {
  const ticks = frozen
    ? {
        months: Object.fromEntries(
          rows.filter((r) => r.chargeBasis !== "one_time").map((r) => [lineKey(r, rows), r.monthMask]),
        ),
        terms: Object.fromEntries(
          rows.filter((r) => r.chargeBasis === "one_time" && r.term).map((r) => [lineKey(r, rows), r.term as Term]),
        ),
      }
    : {};
  return {
    ...ticks,
    overrides: Object.fromEntries(
      rows.filter((r) => r.isOverridden && r.kind !== "adhoc").map((r) => [lineKey(r, rows), r.amount]),
    ),
    removed: rows.filter((r) => r.isRemoved).map((r) => lineKey(r, rows)),
    // removed one-off rows too: their keys are in `removed`, so they price nothing, and a re-freeze keeps them restorable
    added: rows
      .filter((r) => r.kind === "adhoc")
      .sort(bySort)
      .map((r) => ({ key: r.id, label: r.label, basis: r.chargeBasis as ChargeBasis, amount: r.amount })),
  };
}

/** A frozen plan's own structure: the standard amounts written at approval. It never reads the masters again. */
function frozenBase(rows: PlanRow[]): Live & Pick<FeeInput, "moreTransport"> {
  const std = (r: PlanRow | undefined) => (r ? (r.standardAmount ?? r.amount) : 0);
  const tuition = std(rows.find((r) => r.kind === "tuition"));
  const [transport, ...later] = rows.filter((r) => r.kind === "transport").sort(bySort);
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
    transport: transport
      ? {
          area: transport.areaName ?? "",
          monthly: std(transport),
          ...(transport.areaId && { areaId: transport.areaId }),
        }
      : null,
    moreTransport: later.map((r) => ({ areaId: r.areaId!, area: r.areaName ?? "", monthly: std(r) })),
  };
}

/** Before approval: the live structure ⊕ the plan's rows. After: the frozen rows alone. */
export function feeInput(plan: Plan, live: Live | null, join?: { mask: number; term: Term }): FeeInput {
  const base = plan.frozen ? frozenBase(plan.rows) : live;
  if (!base) throw new Error("An unfrozen plan needs the fee structure");
  const input: FeeInput = {
    ...base,
    admissionType: plan.admissionType,
    diff: diffOf(plan.rows, plan.frozen),
    discounts: plan.discounts,
  };
  // an unfrozen plan's ticks come from the join date, never from its rows (plan M11 decision 3)
  return plan.frozen || !join ? input : withJoin(input, join);
}

/** Every line, removed ones too, ticked from the join date (plan M11 decisions 3 and 4). */
function withJoin(input: FeeInput, join: { mask: number; term: Term }): FeeInput {
  const all = computeFeePlan({ ...input, diff: { ...input.diff, removed: [] } }).lines;
  const months = Object.fromEntries(all.filter((l) => l.basis !== "one_time").map((l) => [l.key, join.mask]));
  const terms = Object.fromEntries(all.filter((l) => l.basis === "one_time").map((l) => [l.key, join.term]));
  return { ...input, diff: { ...input.diff, months, terms } };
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
    areaId: l.areaId ?? null,
    label: l.label,
    chargeBasis: l.basis,
    monthMask: l.months,
    term: l.term ?? null,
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

type Join = { mask: number; term: Term };

/**
 * A frozen plan's month masks and one-time terms after the admission date moved from `from` to `to` (plan M13, decision
 * 11): masks by `moveJoin`, one-time rows in the old join term go to the new one, every other tick and term stays. Without
 * `moved` they are the rows' own.
 */
export function moveTicks(old: Pick<PlanDiff, "months" | "terms">, moved?: { from: Join; to: Join }) {
  if (!moved) return { months: old.months, terms: old.terms };
  const first = (m: number) => 31 - Math.clz32(m & -m); // lowest set bit = the join month
  const { from, to } = moved;
  return {
    months: Object.fromEntries(
      Object.entries(old.months ?? {}).map(([k, m]) => [k, moveJoin(m, first(from.mask), first(to.mask))]),
    ),
    terms: Object.fromEntries(Object.entries(old.terms ?? {}).map(([k, t]) => [k, t === from.term ? to.term : t])),
  };
}

/**
 * A grade or type corrected after approval (Option A, ADR-023): the sheet's figures for the corrected grade and type,
 * with the officer's choices kept: which lines are ✕, which selected fee types the student takes, the one-off lines and
 * the discounts. An amount set by hand on a grade line goes back to the sheet's. Transport is priced by area, not
 * grade, so every area stays as frozen. Every row keeps its month mask and term by line key (plan M13, decision 11); with
 * `moved` (the admission date changed) they follow the new join month (`moveTicks`).
 */
export function repriceInput(
  rows: PlanRow[],
  discounts: Discount[],
  structure: FeeStructure,
  admissionType: AdmissionType,
  join: Join | undefined,
  moved?: { from: Join; to: Join },
): FeeInput {
  const old = diffOf(rows, true);
  const selected = new Map(structure.feeTypes.filter((f) => f.appliesTo === "selected").map((f) => [f.key, f.amount]));
  const overrides: Record<string, number> = {};
  for (const r of rows)
    if (r.kind === "fee_type" && selected.has(r.feeTypeId!)) overrides[r.feeTypeId!] = selected.get(r.feeTypeId!)!;
  for (const [k, v] of Object.entries(old.overrides)) if (k.startsWith("transport")) overrides[k] = v;
  const base = frozenBase(rows);
  const input: FeeInput = {
    structure,
    admissionType,
    transport: base.transport,
    moreTransport: base.moreTransport,
    diff: { overrides, removed: old.removed, added: old.added, ...moveTicks(old, moved) },
    discounts,
  };
  if (!join) return input;
  // a line only the new grade has starts from the (current) join, like a fresh plan's: months from the join month, one-time in its term
  const months = { ...input.diff!.months };
  const terms = { ...input.diff!.terms };
  for (const l of computeFeePlan({ ...input, diff: { ...input.diff, removed: [] } }).lines)
    if (l.basis === "one_time") terms[l.key] ??= join.term;
    else months[l.key] ??= join.mask;
  return { ...input, diff: { ...input.diff, months, terms } };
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

const MONTH_NAMES = [
  "April",
  "May",
  "June",
  "September",
  "October",
  "November",
  "December",
  "January",
  "February",
  "March",
];

/**
 * A fee change in words for the plan's note (plan M13, decision 13): per line the months unticked or ticked (with
 * their figures added up) and the amount set, then each term whose total moved, joined with " · ".
 */
export function changeSummary(before: FeePlan, after: FeePlan): string {
  const was = new Map(before.lines.map((l) => [l.key, l]));
  const now = new Set(after.lines.map((l) => l.key));
  const nameOf = (l: FeeLine) =>
    l.kind === "transport" ? (l.key === "transport" ? "transport" : `${l.area} transport`) : l.label.toLowerCase();
  const parts: string[] = [];
  for (const l of after.lines) {
    const b = was.get(l.key);
    const name = nameOf(l);
    if (!b) {
      parts.push(`added ${name} (${formatAed(l.annual)})`);
      continue;
    }
    const moved = (verb: string, bits: number, plan: FeePlan, line: FeeLine) => {
      const months = MONTH_NAMES.flatMap((m, i) =>
        bits & (1 << i) ? [{ m, v: monthFigures(line, plan.tuition.terms)[i] ?? 0 }] : [],
      );
      if (months.length)
        parts.push(
          `${verb} ${months.map((x) => x.m).join(", ")} ${name} (${formatAed(months.reduce((n, x) => n + x.v, 0))})`,
        );
    };
    moved("unticked", b.months & ~l.months, before, b);
    moved("ticked", l.months & ~b.months, after, l);
    if (b.amount !== l.amount && l.basis !== "termly") parts.push(`${name} set to ${formatAed(l.amount)}`);
  }
  for (const b of before.lines) if (!now.has(b.key)) parts.push(`removed ${nameOf(b)}`);
  before.terms.forEach((t, i) => {
    if (t !== after.terms[i]) parts.push(`Term ${i + 1} ${formatAed(t)} → ${formatAed(after.terms[i])}`);
  });
  return parts.join(" · ");
}
