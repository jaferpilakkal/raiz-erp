// Which absences count (stage 2, decision 6; ADR-055). Worked out when read, never stored. Pure. Days are "2027-10-25".
import { isWorkingDay, type Holiday } from "@/lib/hr/days";

export type AbsenceDay = { day: string; half: boolean; approved: boolean };

/**
 * A day counts once it has come (gap 7) and while it is a school day of the child's own institution: its holiday list
 * as it stands now decides, whenever the holiday was added or taken off.
 */
export const counted = <A extends { day: string }>(rows: readonly A[], holidays: readonly Holiday[], today: string) =>
  rows.filter((a) => a.day <= today && isWorkingDay(a.day, holidays));

export type AbsenceFigures = { away: number; approved: number; without: number };

/** Days away, with approved leave and without (T7); half a day is a half. */
export function absenceFigures(
  rows: readonly AbsenceDay[],
  holidays: readonly Holiday[],
  today: string,
): AbsenceFigures {
  const f = { away: 0, approved: 0, without: 0 };
  for (const a of counted(rows, holidays, today)) {
    const n = a.half ? 0.5 : 1;
    f.away += n;
    f[a.approved ? "approved" : "without"] += n;
  }
  return f;
}

/** Why an absence of this day cannot be recorded, or null (T9, gap 18). */
export function dayRefusal(
  day: string,
  { year, holidays, today }: { year: { from: string; to: string }; holidays: readonly Holiday[]; today: string },
): string | null {
  if (day > today) return "Choose today or an earlier day. A day to come is a leave request.";
  if (day < year.from || day > year.to) return "This day is not in the class’s school year.";
  if (!isWorkingDay(day, holidays)) return "This day is a weekend or a holiday.";
  return null;
}
