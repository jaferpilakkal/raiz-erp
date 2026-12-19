// The year HR counts in (DR-55): the employing institution's own academic year, from its stored dates.
import { yearsOf } from "@/lib/db/years";
import { schoolYear } from "@/lib/hr/days";
import { spanOf, yearOn } from "@/lib/years";

/** An institution's years, the newest first, and the one a day is in. April to March, with no id, before it has any. */
export async function hrYears(institutionId: string, day: string) {
  const stored = (await yearsOf([institutionId])).map(({ id, label, startDate, endDate }) => ({ id, label, startDate, endDate })); // prettier-ignore
  const { from, to } = schoolYear(day);
  const none = { id: "", label: `${from.slice(0, 4)}-${to.slice(0, 4)}`, startDate: from, endDate: to };
  const own = stored.length ? stored : [none];
  const years = own.map((y) => ({ ...y, ...spanOf(own, y) })).reverse();
  return { years, now: yearOn(years, day)! };
}
export type HrYear = Awaited<ReturnType<typeof hrYears>>["now"];

/** The rows of one year, and the years a list offers: this one and those that have something. */
export function inYear<R>(
  { years, now }: { years: HrYear[]; now: HrYear },
  asked: unknown,
  rows: R[],
  on: (row: R) => string,
) {
  const year = years.find((y) => y.id === asked) ?? now;
  const of = new Map(rows.map((r) => [r, yearOn(years, on(r))]));
  const some = new Set(of.values());
  return { year, rows: rows.filter((r) => of.get(r) === year), offered: years.filter((y) => y === now || y === year || some.has(y)) }; // prettier-ignore
}
