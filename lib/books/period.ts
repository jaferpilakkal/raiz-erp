// The times a sheet can show: a day, a month, a quarter or year of the financial year, a term of the academic year,
// each cut to the days there are, from the books' first day to today. Pure: no I/O.
import { termSpan, type FeeYear, type Term } from "@/lib/fees/terms";
import { formatDate, formatMonth } from "@/lib/format";
import { monthEnd, nextDay, nextMonth, yearStart } from "./dates";

export const BYS = { day: "Day", month: "Month", quarter: "Quarter", term: "Term", year: "Year" } as const;
export type By = keyof typeof BYS;
const TITLES: Record<By, string> = {
  day: "Daily sheet",
  month: "Monthly sheet",
  quarter: "Quarterly sheet",
  term: "Term sheet",
  year: "Yearly sheet",
};
/**
 * `key` is what its address says: a day, or the month a longer time starts in. `from` and `to` are the days there are,
 * `ends` its last day, which may be still to come.
 */
export type Period = { by: By; key: string; label: string; title: string; from: string; to: string; ends: string };
export type Calendar = {
  today: string;
  goLive: string;
  /** The month the financial year starts in. */
  yearMonth: number;
  /** The academic years, which have the terms. */
  years: (FeeYear & { label: string; endDate: string })[];
};

/** A day there is, as an address says it: not 31 February. */
const isDay = (key: string) => {
  const at = new Date(key);
  return !isNaN(+at) && at.toISOString().slice(0, 10) === key;
};
const before = (day: string) => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);

/** Every month, quarter, term or year with a day in it between the books' first day and today, the oldest first. */
export function periodsOf(by: Exclude<By, "day">, { today, goLive, yearMonth, years }: Calendar): Period[] {
  const whole: { label: string; from: string; to: string }[] = [];
  if (by === "term")
    for (const year of years.toSorted((a, b) => a.startDate.localeCompare(b.startDate)))
      for (const term of [1, 2, 3] as Term[])
        whole.push({ label: `Term ${term}, ${year.label}`, ...termSpan(term, year) });
  else {
    const months = { month: 1, quarter: 3, year: 12 }[by];
    let n = 0;
    for (let from = yearStart(goLive, yearMonth).slice(0, 7); `${from}-01` <= today; n++) {
      let last = from;
      for (let i = 1; i < months; i++) last = nextMonth(last);
      const [a, z] = [formatMonth(from), formatMonth(last)];
      const sameYear = from.slice(0, 4) === last.slice(0, 4);
      whole.push({
        label: {
          month: a,
          quarter: `Q${(n % 4) + 1}, ${sameYear ? a.slice(0, 3) : a}–${z}`,
          year: sameYear ? from.slice(0, 4) : `${from.slice(0, 4)}–${last.slice(0, 4)}`,
        }[by],
        from: `${from}-01`,
        to: monthEnd(last),
      });
      from = nextMonth(last);
    }
  }
  return whole
    .filter((p) => p.to >= goLive && p.from <= today)
    .map(({ label, from, to }) => ({
      by,
      key: from.slice(0, 7),
      label,
      title: TITLES[by],
      from: from < goLive ? goLive : from,
      to: to > today ? today : to,
      ends: to,
    }));
}

/** The period an address names, or the current one; a month where no term has begun. */
export function periodOf(by: By, key: string | undefined, c: Calendar): Period {
  if (by === "day") {
    const asked = key && isDay(key) ? key : c.today;
    const day = asked > c.today ? c.today : asked < c.goLive ? c.goLive : asked;
    return { by, key: day, label: formatDate(day), title: TITLES.day, from: day, to: day, ends: day };
  }
  const all = periodsOf(by, c);
  return all.find((p) => p.key === key) ?? all.at(-1) ?? periodOf("month", key, c);
}

/** The keys of the period before and the one after, while there are any. */
export function besides(p: Period, c: Calendar): { previous?: string; next?: string } {
  if (p.by === "day")
    return {
      previous: p.key > c.goLive ? before(p.key) : undefined,
      next: p.key < c.today ? nextDay(p.key) : undefined,
    };
  const all = periodsOf(p.by, c);
  const i = all.findIndex((x) => x.key === p.key);
  return { previous: all[i - 1]?.key, next: all[i + 1]?.key };
}
