// Which of an institution's own years a day belongs to, and which one a page opens on (audit §10.4 items 10 and 15). The
// current year is worked out from the dates, never stored (ADR-048). Days are "YYYY-MM-DD", so they compare as text.
import { nextDay } from "@/lib/books/dates";

export type YearDates = { startDate: string; endDate: string };

/** The most calendar months a year may touch, so only a slip like 2072 for 2027 is refused. */
export const MAX_YEAR_MONTHS = 31;

/** Calendar months from the first day's to the last day's, both counted: 1 April to 31 March is 12. */
export const monthsIn = (y: YearDates) => {
  const month = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));
  return month(y.endDate) - month(y.startDate) + 1;
};

export const overlap = (a: YearDates, b: YearDates) => a.startDate <= b.endDate && b.startDate <= a.endDate;

const inOrder = <Y extends YearDates>(years: readonly Y[]) =>
  [...years].sort((a, b) => a.startDate.localeCompare(b.startDate));

/** One institution's year on a day: the one that contains it; between two years the next; after the last, the last. */
export function yearOn<Y extends YearDates>(years: readonly Y[], day: string): Y | null {
  const sorted = inOrder(years);
  return sorted.find((y) => day <= y.endDate) ?? sorted.at(-1) ?? null;
}

/** One institution's year that follows another's: the one with the day after `ended`, or the first one after it. */
export const yearFollowing = <Y extends YearDates>(years: readonly Y[], ended: string): Y | null =>
  inOrder(years).find((y) => y.endDate > ended) ?? null;

/** The year before it, if the institution has one. */
export const yearBefore = <Y extends YearDates>(years: readonly Y[], y: YearDates): Y | null =>
  inOrder(years).findLast((o) => o.endDate < y.startDate) ?? null;

/** A year's days as `yearOn` gives them out: from the day after the year before ended, so a day between two is in one. */
export function spanOf(years: readonly YearDates[], y: YearDates): { from: string; to: string } {
  const before = yearBefore(years, y);
  return { from: before ? nextDay(before.endDate) : y.startDate, to: y.endDate };
}

/**
 * Of a child's ended years, given newest first, the one they were last at school in: a place given up before its year
 * began was never theirs, whenever that was (DR-06). With no year begun, the newest.
 */
export const lastLeft = <Y extends { startDate: string; endedOn: string | null }>(ended: readonly Y[]): Y =>
  ended.find((y) => y.startDate <= y.endedOn!) ?? ended[0]!;

/** The year after it, if the institution has one. */
export const yearAfter = <Y extends YearDates>(years: readonly Y[], y: YearDates): Y | null =>
  inOrder(years).find((n) => n.startDate > y.endDate) ?? null;

/**
 * One institution's current year (the one that contains the day, and the last one once all are over) and the one after
 * it; before the first year and between two there is no current one, and the next is the one to come.
 */
export function currentAndNext<Y extends YearDates>(years: readonly Y[], day: string) {
  const now = yearOn(years, day);
  const current = now && now.startDate <= day ? now : null;
  return { current, next: current ? yearAfter(years, current) : now };
}

/**
 * The year one institution's pages open on: the day's, or the next one while the day's has no children in Raiz (until
 * April 2027 they are still in the sheet).
 */
export function openingYear<Y extends YearDates & { hasChildren: boolean }>(
  years: readonly Y[],
  day: string,
): Y | null {
  const now = yearOn(years, day);
  return now && !now.hasChildren ? (yearAfter(years, now) ?? now) : now;
}
