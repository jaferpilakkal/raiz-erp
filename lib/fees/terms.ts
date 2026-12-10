import type { Aed, FeeLine } from "./types";

export type Term = 1 | 2 | 3;

/**
 * The term a date falls in, for an academic year that starts on `yearStart` (1 April; requirements P2.3, F0): up to
 * 30 June of the start year Term 1 (earlier dates too), 1 July – 31 December Term 2, from 1 January Term 3. Dates are
 * ISO `YYYY-MM-DD`, so they compare as text.
 */
export function termOf(date: string, yearStart: string): Term {
  const y = Number(yearStart.slice(0, 4));
  if (date < `${y}-07-01`) return 1;
  return date < `${y + 1}-01-01` ? 2 : 3;
}

/** Bit indexes (0 = April … 9 = March; July and August are not billed) of each term's billable months. */
export const MONTHS_OF_TERM: Record<Term, readonly number[]> = { 1: [0, 1, 2], 2: [3, 4, 5, 6], 3: [7, 8, 9] };

/** The billable months' short names in mask order (bit 0 = April; July and August are not billed). */
export const MONTH_SHORT = ["Apr", "May", "Jun", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"] as const;

/** A month mask in words: "10 months" for the whole year, else its runs, like "Apr–Jun, Jan–Mar" (ADR-038). */
export function monthsLabel(mask: number): string {
  if (mask === 1023) return "10 months";
  const runs: string[] = [];
  for (let i = 0; i < 10; i++) {
    if (!(mask & (1 << i))) continue;
    let j = i;
    while (j < 9 && mask & (1 << (j + 1))) j++;
    runs.push(j === i ? MONTH_SHORT[i]! : `${MONTH_SHORT[i]}–${MONTH_SHORT[j]}`);
    i = j;
  }
  return runs.join(", ") || "no months";
}

/** How a fee is charged, in words: "3 terms" (tuition), "One-time, Term 2", "Monthly, Sep–Mar" (ADR-038). */
export const chargedLabel = (l: { basis: string; months?: number; term?: number }) =>
  l.basis === "termly"
    ? "3 terms"
    : l.basis === "one_time"
      ? `One-time, Term ${l.term ?? 1}`
      : `Monthly, ${monthsLabel(l.months ?? 1023)}`;

/** `amount` shared over `n` months in whole dirhams; earlier months take the extra dirham, so the shares add up. */
export function monthSplit(amount: Aed, n: number): Aed[] {
  const base = Math.floor(amount / n);
  const extra = amount - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/**
 * The ticked months and the one-time term for a student joining on `admissionDate` (plan M11, decision 5): before
 * or in April nothing is unticked, otherwise every billable month before the joining month is (July and August join
 * as September).
 */
export function joinTicks(admissionDate: string, yearStart: string): { mask: number; term: Term } {
  const term = termOf(admissionDate, yearStart);
  const month = Number(admissionDate.slice(5, 7));
  const first =
    admissionDate < `${yearStart.slice(0, 4)}-05-01`
      ? 0
      : month <= 3
        ? month + 6
        : month >= 9
          ? month - 6
          : month <= 6
            ? month - 4
            : 3;
  return { mask: (1023 >> first) << first, term };
}

/**
 * The bit index (0 = April … 9 = March) of the last billed month on or before `date`: -1 before the year starts, 9 after
 * March; July and August have no bit, so they stay at June (2). Plan M13, decision 10 (a withdrawal's effective month).
 */
export function monthIndexOf(date: string, yearStart: string): number {
  const y = Number(yearStart.slice(0, 4));
  if (date < `${y}-04-01`) return -1;
  if (date >= `${y + 1}-04-01`) return 9;
  const m = Number(date.slice(5, 7));
  return m >= 9 ? m - 6 : m >= 4 ? Math.min(m - 4, 2) : m + 6;
}

/** `mask` with every month after `monthIndex` (bit 0 = April … 9 = March) cleared; -1 (before April) clears all. */
export const afterMonth = (mask: number, monthIndex: number): number => mask & ((1 << (monthIndex + 1)) - 1);

/**
 * `mask` when the join month moves from `oldJoin` to `newJoin` (month indexes, the first ticked bit of `joinTicks`;
 * plan M13, decision 11): months before the new join are unticked, months only unticked by the old join are ticked,
 * every other tick stays (a hand untick elsewhere is kept).
 */
export function moveJoin(mask: number, oldJoin: number, newJoin: number): number {
  const from = (join: number) => (1023 >> join) << join;
  return (mask & from(newJoin)) | (from(newJoin) & ~from(oldJoin));
}

/**
 * What of a payment goes ahead to terms not yet due (requirements P2.5; the owner, 8 Dec 2026): each such term's
 * share of `allocate`'s split, in term order. Empty when the payment stays within what is due now. While nothing is
 * due yet (before the year starts) the first term that still owes counts as due (the owner, Q32 B, 9 Dec 2026:
 * "dont ask"); `allocate` fills it first, so it is the split's first share.
 */
export function paidAhead(split: [Aed, Aed, Aed], due: [boolean, boolean, boolean]): { term: Term; amount: Aed }[] {
  const first = due.includes(true) ? -1 : split.findIndex((amount) => amount > 0);
  return split.flatMap((amount, i) =>
    amount > 0 && !due[i] && i !== first ? [{ term: (i + 1) as Term, amount }] : [],
  );
}

/** A term is due from its first day: 1 April, 1 September, 1 January. */
export function isDue(term: Term, today: string, yearStart: string): boolean {
  const y = Number(yearStart.slice(0, 4));
  return today >= [`${y}-04-01`, `${y}-09-01`, `${y + 1}-01-01`][term - 1]!;
}

export type TermState = "—" | "Not due" | "Unpaid" | "Part paid" | "Paid" | "Overpaid";

/** A term's state on the collection list (plan M11, decision 12). */
export function termState(total: Aed, paid: Aed, due: boolean): TermState {
  // a term a change emptied (a withdrawal) after it was paid: the money can never be owed, so it shows at once
  if (total === 0) return paid > 0 ? "Overpaid" : "—";
  // money that already covers a term shows before its due date (the owner, Q23 A, 4 Dec 2026)
  if (paid === 0) return due ? "Unpaid" : "Not due";
  return paid < total ? "Part paid" : paid === total ? "Paid" : "Overpaid";
}

/**
 * A line's figure in each of the ten billable months (bit 0 = April), null where the month is unticked; a one-time
 * line has none. A month with its own figure shows it (owner, 7 Dec 2026); otherwise tuition shows its term's
 * `monthSplit` shares, the same ones the engine adds up (`tuitionTerms` is the plan's `tuition.terms`).
 */
export function monthFigures(
  line: Pick<FeeLine, "basis" | "months" | "amount" | "monthAmounts">,
  tuitionTerms: [Aed, Aed, Aed],
) {
  const out: (Aed | null)[] = Array(10).fill(null);
  if (line.basis === "one_time") return out;
  for (const t of [1, 2, 3] as const) {
    const bits = MONTHS_OF_TERM[t];
    const shares = line.basis === "termly" ? monthSplit(tuitionTerms[t - 1], bits.length) : null;
    bits.forEach((b, j) => {
      if (line.months & (1 << b)) out[b] = line.monthAmounts?.[b] ?? (shares ? shares[j] : line.amount);
    });
  }
  return out;
}

/** The fee list's amount column: "Pending", or in the monthly view "Due to Oct" (month 1 = April … 10 = March). */
export const amountLabel = (month?: number) => (month ? `Due to ${MONTH_SHORT[month - 1]}` : "Pending");

/**
 * What each term owes up to and including billable month `month` (1 = April … 10 = March; ADR-041, the monthly due
 * filter): its whole total once the month is its last or later, nothing before its first, and in between its lines'
 * month figures so far plus its one-time lines, never more than the term's total as it stands (`totals`). One-time
 * lines count from the term's first billed month: its first month, or for a pupil who joins mid-term the first month
 * any line is ticked. `tuitionTerms` is the plan's `tuition.terms`, as `monthFigures` takes it.
 */
export function owedThroughMonth(
  totals: [Aed, Aed, Aed],
  lines: Pick<FeeLine, "basis" | "months" | "amount" | "monthAmounts" | "term">[],
  tuitionTerms: [Aed, Aed, Aed],
  month: number,
): [Aed, Aed, Aed] {
  if (!Number.isInteger(month) || month < 1 || month > 10) throw new RangeError("A month is 1 (April) to 10 (March)");
  const figures = lines.map((l) => monthFigures(l, tuitionTerms));
  return ([1, 2, 3] as const).map((t) => {
    const bits = MONTHS_OF_TERM[t];
    if (month > bits.at(-1)!) return totals[t - 1];
    const billedFrom = bits.find((b) => figures.some((f) => f[b] !== null)) ?? bits[0]!;
    const soFar = lines.reduce(
      (sum, l, i) =>
        sum +
        (l.basis === "one_time"
          ? (l.term ?? 1) === t && month > billedFrom
            ? l.amount
            : 0
          : bits.reduce((s, b) => s + (b < month ? (figures[i]![b] ?? 0) : 0), 0)),
      0,
    );
    return Math.min(soFar, totals[t - 1]);
  }) as [Aed, Aed, Aed];
}

/**
 * A payment's split over the terms (plan M12, decision 4): Term 1 first, then 2, then 3, each up to what it owes
 * (`owed` is never negative). More than they owe in all is the caller's to refuse first.
 */
export function allocate(amount: Aed, owed: [Aed, Aed, Aed]): [Aed, Aed, Aed] {
  if (amount > owed[0] + owed[1] + owed[2]) throw new Error("allocate: more than the terms owe");
  let left = amount;
  return owed.map((o) => {
    const take = Math.min(left, o);
    left -= take;
    return take;
  }) as [Aed, Aed, Aed];
}

/**
 * The VAT inside a VAT-inclusive `amount` (5%, ADR-025), in whole fils by integer arithmetic only: the VAT is
 * amount x 100 x 5/105, rounded half up; the rest is the amount before VAT.
 */
export function vatSplit(amount: Aed): { beforeVatFils: number; vatFils: number } {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error("vatSplit: amount must be a positive whole number");
  const vatFils = Math.floor((amount * 200 + 21) / 42);
  return { beforeVatFils: amount * 100 - vatFils, vatFils };
}
