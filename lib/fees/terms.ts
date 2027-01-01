import type { Aed, FeeLine, FeePlan } from "./types";

export type Term = 1 | 2 | 3;

/** The billed months of Terms 1, 2 and 3, each a month mask. */
export type TermMonths = [number, number, number];

/**
 * A year as the fees read it (ADR-050). A month is its place in the year: bit 0 is the calendar month of the first day,
 * so a year from 1 April that bills April to June and September to March has the terms 7, 480 and 3584.
 */
export type FeeYear = { startDate: string; termMonths: TermMonths };

/** A mask for "every month the year bills", whichever those are. */
export const EVERY_MONTH = 2 ** 31 - 1;

/** The months of a mask, as bit indexes. */
export const bitsOf = (mask: number) =>
  Array.from({ length: 32 - Math.clz32(mask) }, (_, b) => b).filter((b) => mask & (1 << b));
const firstBit = (mask: number) => 31 - Math.clz32(mask & -mask);
const lastBit = (mask: number) => 31 - Math.clz32(mask);

/** Every month the year bills. */
export const billedMonths = ([t1, t2, t3]: TermMonths) => t1 | t2 | t3;

/** The month of `date` (or of "YYYY-MM") as its place in the year; below 0 before it. */
export const monthOf = (date: string, yearStart: string) =>
  (Number(date.slice(0, 4)) - Number(yearStart.slice(0, 4))) * 12 +
  Number(date.slice(5, 7)) -
  Number(yearStart.slice(5, 7));

/** The calendar month at a place in the year, as "YYYY-MM". */
export function monthAt(bit: number, yearStart: string): string {
  const n = Number(yearStart.slice(0, 4)) * 12 + Number(yearStart.slice(5, 7)) - 1 + bit;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
}

const NAMES = "January February March April May June July August September October November December".split(" ");

/** "April" at a place in the year, or "Apr". After twelve months the names repeat, so those say their year. */
export function monthName(bit: number, yearStart: string, short = false): string {
  const [year, month] = monthAt(bit, yearStart).split("-");
  const name = NAMES[Number(month) - 1]!;
  return `${short ? name.slice(0, 3) : name}${bit > 11 ? ` ${year}` : ""}`;
}

/**
 * The term a date falls in (requirements P2.3, F0): Term 1 up to the end of its last billed month (earlier dates too),
 * then Term 2 up to the end of its own, then Term 3. So the months between two terms count to the next one.
 */
export function termOf(date: string, { startDate, termMonths }: FeeYear): Term {
  const month = monthOf(date, startDate);
  return month <= lastBit(termMonths[0]) ? 1 : month <= lastBit(termMonths[1]) ? 2 : 3;
}

/** The day a term is due: the first of its first billed month, or the year's first day when that is later. */
export function termStart(term: Term, { startDate, termMonths }: FeeYear): string {
  const first = `${monthAt(firstBit(termMonths[term - 1]), startDate)}-01`;
  return first > startDate ? first : startDate;
}

/**
 * The days of a term, as `termOf` counts them: the months between two terms are the next one's. Term 1 begins with the
 * year and Term 3 ends with it.
 */
export function termSpan(term: Term, year: FeeYear & { endDate: string }): { from: string; to: string } {
  const after = (t: 1 | 2) => `${monthAt(lastBit(year.termMonths[t - 1]!) + 1, year.startDate)}-01`;
  const last = (t: 1 | 2) => new Date(Date.parse(after(t)) - 86_400_000).toISOString().slice(0, 10);
  return { from: term === 1 ? year.startDate : after(term === 2 ? 1 : 2), to: term === 3 ? year.endDate : last(term) };
}

/** A year's pattern from its ticked months ("2027-04") and the ones Terms 2 and 3 start in; null unless every term has one. */
export function termMonthsOf(startDate: string, billed: string[], term2: string | null, term3: string | null) {
  if (!term2 || !term3 || !billed.includes(term2) || !billed.includes(term3)) return null;
  const bits = billed.map((m) => monthOf(m, startDate));
  const [second, third] = [monthOf(term2, startDate), monthOf(term3, startDate)];
  const between = (a: number, b: number) =>
    bits.filter((bit) => bit >= a && bit < b).reduce((mask, bit) => mask | (1 << bit), 0);
  const terms: TermMonths = [between(0, second), between(second, third), between(third, 31)];
  return terms.every(Boolean) ? terms : null;
}

/** The year's billed months as a table's columns: each with its term and, on a term's first, how many that term has. */
export const monthColumns = (year: FeeYear) =>
  year.termMonths.flatMap((months, t) =>
    bitsOf(months).map((bit, i, all) => ({
      bit,
      name: monthName(bit, year.startDate, true),
      term: (t + 1) as Term,
      span: i === 0 ? all.length : 0,
    })),
  );

/**
 * A fee's ticks in another year, or in its own once the first day has moved to another month: the same months; one that
 * is no longer there hands its tick to the month of its name (a year moved from 2027 to 2028).
 */
export function moveMonths(mask: number, old: FeeYear, next: FeeYear): number {
  if (mask === EVERY_MONTH) return mask;
  const months = (m: number, y: FeeYear) => bitsOf(m).map((b) => ({ b, at: monthAt(b, y.startDate) }));
  const had = months(billedMonths(old.termMonths), old);
  const ticked = had.filter((m) => mask & (1 << m.b)).map((m) => m.at);
  const now = months(billedMonths(next.termMonths), next);
  const gone = ticked.filter((t) => !now.some((m) => m.at === t)).map((t) => t.slice(5));
  return now
    .filter(({ at }) => (had.some((m) => m.at === at) ? ticked.includes(at) : gone.includes(at.slice(5))))
    .reduce((sum, m) => sum | (1 << m.b), 0);
}

/** Ticks as they are kept while a fee still follows its year: every billed month stays "every month the year bills". */
export function keptTicks(mask: number, year: FeeYear): number {
  const billed = billedMonths(year.termMonths);
  return (mask & billed) === billed ? EVERY_MONTH : mask & billed;
}

/** Months in words as runs of billed months, like "Apr–Jun, Jan–Mar"; a month the year does not bill breaks no run. */
export function monthRuns(mask: number, year: FeeYear): string {
  const runs: number[][] = [];
  let open = false;
  for (const b of bitsOf(billedMonths(year.termMonths))) {
    const ticked = !!(mask & (1 << b));
    if (ticked && open) runs.at(-1)!.push(b);
    else if (ticked) runs.push([b]);
    open = ticked;
  }
  const name = (b: number) => monthName(b, year.startDate, true);
  return runs.map((r) => (r.length > 1 ? `${name(r[0]!)}–${name(r.at(-1)!)}` : name(r[0]!))).join(", ");
}

/** The year's billed months in words, like "10 · Apr–Jun, Sep–Mar": here a month not billed does break a run. */
export function billedLabel(year: FeeYear): string {
  const billed = billedMonths(year.termMonths);
  return `${bitsOf(billed).length} · ${monthRuns(billed, { ...year, termMonths: [EVERY_MONTH, 0, 0] })}`;
}

/** A month mask in words: "10 months" for every billed month, else its runs (ADR-038). */
export function monthsLabel(mask: number, year: FeeYear): string {
  const all = billedMonths(year.termMonths);
  return (mask & all) === all ? `${bitsOf(all).length} months` : monthRuns(mask, year) || "no months";
}

/** How a fee is charged, in words: "3 terms" (tuition), "One-time, Term 2", "Monthly, Sep–Mar" (ADR-038). */
export const chargedLabel = (l: { basis: string; months?: number; term?: number }, year: FeeYear) =>
  l.basis === "termly"
    ? "3 terms"
    : l.basis === "one_time"
      ? `One-time, Term ${l.term ?? 1}`
      : `Monthly, ${monthsLabel(l.months ?? EVERY_MONTH, year)}`;

/** `amount` shared over `n` months in whole dirhams; earlier months take the extra dirham, so the shares add up. */
export function monthSplit(amount: Aed, n: number): Aed[] {
  const base = Math.floor(amount / n);
  const extra = amount - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/** `mask` without the months before `bit`. */
const from = (mask: number, bit: number) => {
  const b = Math.min(Math.max(bit, 0), 31); // a shift works on 0 to 31 only
  return (mask >> b) << b;
};

/**
 * The ticked months and the one-time term for a student joining on `admissionDate` (plan M11, decision 5): every billed
 * month from the joining month on (one who joins between two terms starts with the next), all of them before the year.
 */
export const joinTicks = (admissionDate: string, year: FeeYear): { mask: number; term: Term } => ({
  mask: from(billedMonths(year.termMonths), monthOf(admissionDate, year.startDate)),
  term: termOf(admissionDate, year),
});

/** Every month up to and with that of `date`, as a mask; none before the year's first day (a withdrawal, plan M13, decision 10). */
export const monthsTo = (date: string, yearStart: string) =>
  date < yearStart ? 0 : 2 ** (Math.min(monthOf(date, yearStart), 30) + 1) - 1;

/**
 * `mask` when the join month moves from `oldJoin` to `newJoin` (bits, the first ticked one of `joinTicks`; plan M13,
 * decision 11): months before the new join are unticked, months of `billed` only unticked by the old join are ticked,
 * every other tick stays (a hand untick elsewhere is kept).
 */
export const moveJoin = (mask: number, oldJoin: number, newJoin: number, billed: number) =>
  from(mask, newJoin) | (from(billed, newJoin) & ~from(billed, oldJoin));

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

/** A term is due from its first day (`termStart`). */
export const isDue = (term: Term, today: string, year: FeeYear) => today >= termStart(term, year);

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
 * A line's figure in each month by its place in the year, null where the month is unticked or not billed; a one-time
 * line has none. A month with its own figure shows it (owner, 7 Dec 2026); otherwise tuition shows its term's
 * `monthSplit` shares, the same ones the engine adds up.
 */
export function monthFigures(
  line: Pick<FeeLine, "basis" | "months" | "amount" | "monthAmounts">,
  plan: Pick<FeePlan, "year" | "tuition">,
) {
  const { termMonths } = plan.year;
  const out: (Aed | null)[] = Array(lastBit(termMonths[2]) + 1).fill(null);
  if (line.basis === "one_time") return out;
  termMonths.forEach((months, t) => {
    const bits = bitsOf(months);
    const shares = line.basis === "termly" ? monthSplit(plan.tuition.terms[t]!, bits.length) : null;
    bits.forEach((b, j) => {
      if (line.months & (1 << b)) out[b] = line.monthAmounts?.[b] ?? (shares ? shares[j]! : line.amount);
    });
  });
  return out;
}

/** What a line comes to in each term, its discounts in tuition: the lines add up to the plan's `terms`. */
export function lineByTerm(line: FeeLine, plan: Pick<FeePlan, "year" | "tuition">): [Aed, Aed, Aed] {
  const figures = monthFigures(line, plan);
  return plan.year.termMonths.map((months, t) =>
    line.basis === "one_time"
      ? (line.term ?? 1) === t + 1
        ? line.amount
        : 0
      : bitsOf(months).reduce((sum, b) => sum + (figures[b] ?? 0), 0),
  ) as [Aed, Aed, Aed];
}

/** The fee list's amount column: "Pending", or in the monthly view "Due to Oct" (`month` is "YYYY-MM"). */
export const amountLabel = (month?: string) => (month ? `Due to ${monthName(0, month, true)}` : "Pending");

/**
 * What each term owes up to and including a month, by its place in the plan's year (ADR-041, the monthly due filter):
 * its whole total once the month is its last or later, nothing before its first, and in between its lines' month
 * figures so far plus its one-time lines, never more than the term's total as it stands. One-time lines count from the
 * term's first billed month: its first month, or for a pupil who joins mid-term the first month any line is ticked.
 */
export function owedThroughMonth(
  plan: Pick<FeePlan, "year" | "terms" | "lines" | "tuition">,
  through: number,
): [Aed, Aed, Aed] {
  const figures = plan.lines.map((l) => monthFigures(l, plan));
  return plan.year.termMonths.map((months, t) => {
    const bits = bitsOf(months);
    const total = plan.terms[t]!;
    if (through >= bits.at(-1)!) return total;
    const billedFrom = bits.find((b) => figures.some((f) => f[b] !== null)) ?? bits[0]!;
    const soFar = plan.lines.reduce(
      (sum, l, i) =>
        sum +
        (l.basis === "one_time"
          ? (l.term ?? 1) === t + 1 && through >= billedFrom
            ? l.amount
            : 0
          : bits.reduce((s, b) => s + (b <= through ? (figures[i]![b] ?? 0) : 0), 0)),
      0,
    );
    return Math.min(soFar, total);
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
