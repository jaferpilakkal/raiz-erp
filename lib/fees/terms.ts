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
