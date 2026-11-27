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

/** A term is due from its first day: 1 April, 1 September, 1 January. */
export function isDue(term: Term, today: string, yearStart: string): boolean {
  const y = Number(yearStart.slice(0, 4));
  return today >= [`${y}-04-01`, `${y}-09-01`, `${y + 1}-01-01`][term - 1]!;
}

export type TermState = "—" | "Not due" | "Unpaid" | "Part paid" | "Paid" | "Overpaid";

/** A term's state on the collection list (plan M11, decision 12). */
export function termState(total: Aed, paid: Aed, due: boolean): TermState {
  if (total === 0) return "—";
  if (!due) return "Not due";
  if (paid === 0) return "Unpaid";
  return paid < total ? "Part paid" : paid === total ? "Paid" : "Overpaid";
}

/**
 * A line's figure in each of the ten billable months (bit 0 = April), null where the month is unticked; a one-time
 * line has none. Tuition shows its term's `monthSplit` shares, the same ones the engine adds up (`tuitionTerms` is the
 * plan's `tuition.terms`).
 */
export function monthFigures(line: Pick<FeeLine, "basis" | "months" | "amount">, tuitionTerms: [Aed, Aed, Aed]) {
  const out: (Aed | null)[] = Array(10).fill(null);
  if (line.basis === "one_time") return out;
  for (const t of [1, 2, 3] as const) {
    const bits = MONTHS_OF_TERM[t];
    const shares = line.basis === "termly" ? monthSplit(tuitionTerms[t - 1], bits.length) : null;
    bits.forEach((b, j) => {
      if (line.months & (1 << b)) out[b] = shares ? shares[j] : line.amount;
    });
  }
  return out;
}
