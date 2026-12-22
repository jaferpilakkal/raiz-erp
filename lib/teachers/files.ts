// Report cards and the timetable (T6, T10), pure.
import { bitsOf, monthOf, type FeeYear, type Term } from "@/lib/fees/terms";

/**
 * The term Report cards open on: the last one that has ended, Term 1 before any has (gap 19). A term ends with its last
 * billed month, as everywhere (`termOf`).
 */
export function reportTerm(today: string, { startDate, termMonths }: FeeYear): Term {
  const month = monthOf(today, startDate);
  const ended = termMonths.filter((mask) => bitsOf(mask).at(-1)! < month).length;
  return Math.max(ended, 1) as Term;
}
