// Working days and days employed (remaining-portals §1.4, §3.6). Pure. Days are "2027-10-25", months "2027-10".
import { daysBetween, monthEnd, nextDay, nextMonth, yearStart } from "@/lib/books/dates";

export type Holiday = { from: string; to: string };

const weekend = (day: string) => [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

/** Every Saturday and Sunday, and the institution's own holidays: such a day is never leave. */
export const isWorkingDay = (day: string, holidays: readonly Holiday[]) =>
  !weekend(day) && !holidays.some((h) => h.from <= day && day <= h.to);

/** The working days from one day to another, both counted. */
export function workingDays(from: string, to: string, holidays: readonly Holiday[]): number {
  let n = 0;
  for (let day = from; day <= to; day = nextDay(day)) if (isWorkingDay(day, holidays)) n++;
  return n;
}

/** The day HR finalizes the month. Null when the whole month is holiday. */
export function lastWorkingDay(month: string, holidays: readonly Holiday[]): string | null {
  for (let n = Number(monthEnd(month).slice(8)); n > 0; n--) {
    const day = `${month}-${String(n).padStart(2, "0")}`;
    if (isWorkingDay(day, holidays)) return day;
  }
  return null;
}

/** The part of a month somebody is employed in, or null. */
export function employedIn(month: string, joined: string, lastDay: string | null): { from: string; to: string } | null {
  const [first, last] = [`${month}-01`, monthEnd(month)];
  const from = joined > first ? joined : first;
  const to = lastDay && lastDay < last ? lastDay : last;
  return from <= to ? { from, to } : null;
}

/** Days paid out of 30: a whole month is 30 whatever its length, a part of one the days employed. */
export function paidDays(month: string, joined: string, lastDay: string | null): number {
  const part = employedIn(month, joined, lastDay);
  if (!part) return 0;
  if (part.from === `${month}-01` && part.to === monthEnd(month)) return 30;
  return Math.min(30, daysBetween(part.from, part.to));
}

/** The school year a day is in, April to March: the year of leave and of holidays. */
export function schoolYear(day: string): { from: string; to: string } {
  const from = yearStart(day);
  return { from, to: `${Number(from.slice(0, 4)) + 1}-03-31` };
}

/** Of a person's employments the one they are in on a day, else the one that starts or started last. */
export function employmentOn<E extends { joinedOn: string; lastDay: string | null }>(
  own: readonly E[],
  day: string,
): E | null {
  const latest = [...own].sort((a, b) => b.joinedOn.localeCompare(a.joinedOn));
  return latest.find((e) => e.joinedOn <= day && (!e.lastDay || e.lastDay >= day)) ?? latest[0] ?? null;
}

type Leave = { from: string; to: string; half: boolean; decision: "paid_medical" | "paid_special" | "unpaid" | null };

/** How many days a leave counts: its working days, or half a day. */
export const leaveDays = (l: Omit<Leave, "decision">, holidays: readonly Holiday[]) =>
  workingDays(l.from, l.to, holidays) * (l.half ? 0.5 : 1);

/** A year's days off of one person, of which paid, unpaid and not verified yet (H3). */
export function leaveTotals(
  leaves: readonly Leave[],
  year: { from: string; to: string },
  holidays: readonly Holiday[],
) {
  const t = { off: 0, paid: 0, unpaid: 0, open: 0 };
  for (const l of leaves) {
    const within = { from: l.from > year.from ? l.from : year.from, to: l.to < year.to ? l.to : year.to, half: l.half };
    const days = leaveDays(within, holidays);
    t.off += days;
    t[l.decision === null ? "open" : l.decision === "unpaid" ? "unpaid" : "paid"] += days;
  }
  return t;
}

/** "½", "2", "2½". */
export const daysText = (n: number) => `${Math.floor(n) || (n % 1 ? "" : "0")}${n % 1 ? "½" : ""}`;
/** "half a day", "1 day", "28 days". */
export const daysLabel = (n: number) => (n === 0.5 ? "half a day" : `${daysText(n)} ${n === 1 ? "day" : "days"}`);

export const monthBefore = (month: string) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 2, 1)).toISOString().slice(0, 7);
/** A month and the ones after it, `n` together. */
export const monthsFrom = (month: string, n: number): string[] =>
  n ? [month, ...monthsFrom(nextMonth(month), n - 1)] : [];

export const daysAfter = (day: string, n: number) =>
  new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
