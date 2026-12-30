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
import { billedMonths, bitsOf, monthFigures, monthName, moveJoin, type FeeYear, type Term } from "@/lib/fees/terms";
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
  /** Ticked months, counted from the plan's own year; read only from a frozen plan. */
  monthMask: number;
  /** The term of a one-time line; read from a frozen plan, and before it from an added line's row. */
  term: number | null;
  /** A month's own figure, by its place in the plan's year (null = the usual figure); null when none. Frozen plans only (owner, 7 Dec 2026). */
  monthAmounts: (number | null)[] | null;
};

export type Plan = {
  frozen: boolean;
  /** The plan's own year once frozen (the months as they were at approval), else the institution's (ADR-050). */
  year: FeeYear;
  admissionType: AdmissionType;
  rows: PlanRow[];
  discounts: Discount[];
};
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

/**
 * The officer's changes as the engine takes them. A frozen plan's rows also carry their ticks, terms and month figures;
 * before the freeze only an added line's row does (a one-off line, or a `selected` fee type: `added` names them), the
 * months and term chosen when it was added (owner, 7 Dec 2026). Every other row holds placeholders then.
 */
export function diffOf(
  rows: PlanRow[],
  frozen = false,
  added: ReadonlySet<string> = new Set(),
): PlanDiff & Required<Omit<PlanDiff, "months" | "terms" | "monthAmounts">> {
  const own = rows.filter((r) => frozen || r.kind === "adhoc" || (r.kind === "fee_type" && added.has(r.feeTypeId!)));
  const ticks = {
    months: Object.fromEntries(
      own.filter((r) => r.chargeBasis !== "one_time").map((r) => [lineKey(r, rows), r.monthMask]),
    ),
    terms: Object.fromEntries(
      own.filter((r) => r.chargeBasis === "one_time" && r.term).map((r) => [lineKey(r, rows), r.term as Term]),
    ),
    ...(frozen && {
      monthAmounts: Object.fromEntries(
        rows.flatMap((r) => (r.monthAmounts ? [[lineKey(r, rows), r.monthAmounts] as const] : [])),
      ),
    }),
  };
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
  const selected = new Set(base.structure.feeTypes.filter((f) => f.appliesTo === "selected").map((f) => f.key));
  const input: FeeInput = {
    year: plan.year,
    ...base,
    admissionType: plan.admissionType,
    diff: diffOf(plan.rows, plan.frozen, selected),
    discounts: plan.discounts,
  };
  // an unfrozen plan's ticks follow the join date (plan M11 decision 3), within each line's own months and term
  return plan.frozen || !join ? input : withJoin(input, join);
}

/**
 * Every line, removed ones too, ticked from the join date (plan M11 decisions 3 and 4) within its own months (the fee
 * type's, or those chosen when it was added), and in the later of its own term and the join's (owner, 7 Dec 2026).
 */
function withJoin(input: FeeInput, join: { mask: number; term: Term }): FeeInput {
  const all = computeFeePlan({ ...input, diff: { ...input.diff, removed: [] } }).lines;
  const months = Object.fromEntries(
    all.filter((l) => l.basis !== "one_time").map((l) => [l.key, join.mask & l.months]),
  );
  const terms = Object.fromEntries(
    all.filter((l) => l.basis === "one_time").map((l) => [l.key, Math.max(join.term, l.term ?? 1) as Term]),
  );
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
    monthAmounts: l.monthAmounts ?? null,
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
 * `moved` they are the rows' own. A transport line gains months only if it billed the old join month (stage 3, gap 14):
 * nobody is billed a month they did not ride.
 */
export function moveTicks(
  year: FeeYear,
  old: Pick<PlanDiff, "months" | "terms" | "removed">,
  moved?: { from: Join; to: Join },
) {
  if (!moved) return { months: old.months, terms: old.terms };
  const first = (m: number) => 31 - Math.clz32(m & -m); // lowest set bit = the join month
  const { from, to } = moved;
  const billed = billedMonths(year.termMonths);
  const mask = (key: string, m: number) => {
    const next = moveJoin(m, first(from.mask), first(to.mask), billed);
    const rode = m & (1 << first(from.mask)) && !old.removed?.includes(key);
    return !key.startsWith("transport") || rode ? next : next & m;
  };
  return {
    months: Object.fromEntries(Object.entries(old.months ?? {}).map(([k, m]) => [k, mask(k, m)])),
    terms: Object.fromEntries(Object.entries(old.terms ?? {}).map(([k, t]) => [k, t === from.term ? to.term : t])),
  };
}

/**
 * A grade or type corrected after approval (Option A, ADR-023): the sheet's figures for the corrected grade and type,
 * with the officer's choices kept: which lines are ✕, which selected fee types the student takes, the one-off lines and
 * the discounts. An amount set by hand on a grade line goes back to the sheet's. Transport is priced by area, not
 * grade, so every area stays as frozen. Every row keeps its month mask and term by line key (plan M13, decision 11); with
 * `moved` (the admission date changed) they follow the new join month (`moveTicks`). A month's own figure is kept on
 * transport and one-off lines and goes back to the sheet's on tuition and fee-type lines, as an amount set by hand does.
 */
export function repriceInput(
  year: FeeYear,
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
    year,
    structure,
    admissionType,
    transport: base.transport,
    moreTransport: base.moreTransport,
    diff: {
      overrides,
      removed: old.removed,
      added: old.added,
      ...moveTicks(year, old, moved),
      monthAmounts: Object.fromEntries(
        Object.entries(old.monthAmounts ?? {}).filter(
          ([k]) => k.startsWith("transport") || old.added.some((a) => a.key === k),
        ),
      ),
    },
    discounts,
  };
  if (!join) return input;
  // a line only the new grade has starts from the (current) join, like a fresh plan's: its own months from the join
  // month, a one-time line in the later of its own term and the join's
  const months = { ...input.diff!.months };
  const terms = { ...input.diff!.terms };
  for (const l of computeFeePlan({ ...input, diff: { ...input.diff, removed: [] } }).lines)
    if (l.basis === "one_time") terms[l.key] ??= Math.max(join.term, l.term ?? 1) as Term;
    else months[l.key] ??= join.mask & l.months;
  return { ...input, diff: { ...input.diff, months, terms } };
}

/** What a re-price changes, for the officer to check before it is saved: the lines that move, and the yearly totals. */
export function repriceChanges(before: FeePlan, after: FeePlan) {
  const was = new Map(before.lines.map((l) => [l.key, l]));
  const now = new Map(after.lines.map((l) => [l.key, l]));
  const hand = (l: FeeLine | undefined) =>
    !!l && l.standardAmount !== null && (l.amount !== l.standardAmount || !!l.monthAmounts);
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
 * totals, and what each term then owes. Screen 6 posts it with Approve; approval refuses when the plan now gives
 * another one (ADR-017), so a fee moved between lines, or a one-time fee moved to another term (ADR-038, Codex on
 * #148), is caught even when the year total stays the same.
 */
export const feeFingerprint = (p: FeePlan) =>
  JSON.stringify([p.letter.map((l) => [l.label, l.value]), p.tuition.terms, p.yearly.map((y) => y.total), p.terms]);

/**
 * A fee change in words for the plan's note (plan M13, decision 13): per line the months unticked or ticked (with
 * their figures added up) and the amount set, then each term whose total moved, joined with " · ".
 */
export function changeSummary(before: FeePlan, after: FeePlan): string {
  const was = new Map(before.lines.map((l) => [l.key, l]));
  const now = new Set(after.lines.map((l) => l.key));
  const { startDate, termMonths } = after.year;
  const nameOf = (l: FeeLine) =>
    l.kind === "transport"
      ? l.key === "transport"
        ? "transport"
        : `${l.area} transport`
      : l.kind === "tuition"
        ? l.label.toLowerCase()
        : l.label;
  const parts: string[] = [];
  for (const l of after.lines) {
    const b = was.get(l.key);
    const name = nameOf(l);
    if (!b) {
      parts.push(`added ${name} (${formatAed(l.annual)})`);
      continue;
    }
    const moved = (verb: string, bits: number, plan: FeePlan, line: FeeLine) => {
      const months = bitsOf(bits).map((b) => ({ m: monthName(b, startDate), v: monthFigures(line, plan)[b] ?? 0 }));
      if (months.length)
        parts.push(
          `${verb} ${months.map((x) => x.m).join(", ")} ${name} (${formatAed(months.reduce((n, x) => n + x.v, 0))})`,
        );
    };
    moved("unticked", b.months & ~l.months, before, b);
    moved("ticked", l.months & ~b.months, after, l);
    // a month's own figure set or cleared (owner, 7 Dec 2026), in a month ticked after the change
    const figures = monthFigures(l, after);
    for (const i of bitsOf(l.months & billedMonths(termMonths)))
      if ((b.monthAmounts?.[i] ?? null) !== (l.monthAmounts?.[i] ?? null))
        parts.push(`${name} ${monthName(i, startDate)} set to ${formatAed(figures[i] ?? 0)}`);
    if (b.amount !== l.amount && l.basis !== "termly") parts.push(`${name} set to ${formatAed(l.amount)}`);
  }
  for (const b of before.lines) if (!now.has(b.key)) parts.push(`removed ${nameOf(b)}`);
  before.terms.forEach((t, i) => {
    if (t !== after.terms[i]) parts.push(`Term ${i + 1} ${formatAed(t)} → ${formatAed(after.terms[i])}`);
  });
  return parts.join(" · ");
}
