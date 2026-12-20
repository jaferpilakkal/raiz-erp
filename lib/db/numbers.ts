import { and, eq } from "drizzle-orm";
import { renderNumber } from "@/lib/applications/admission-no";
import { db, type Db, type Tx } from "@/lib/db/client";
import { academicYear, institution, numberCounter } from "@/lib/db/schema";
import { termOf } from "@/lib/fees/terms";
import { yearOn } from "@/lib/years";

export type NumberKind = "receipt" | "credit_note";

/** Where a kind of number has its format (the institution) and its first number (each year): screen 10's Receipts box. */
export const SERIES = {
  receipt: { format: institution.receiptNoFormat, first: "receiptStart" },
  credit_note: { format: institution.creditNoteFormat, first: "creditNoteStart" },
} as const;

/**
 * The year whose series a day's numbers are in: the institution's own year that contains the day, whichever year the
 * money is for (the owner, 18 Dec 2026, Q11); between two years the next one. Null when it has no year yet.
 */
export async function seriesYear(exec: Db | Tx, institutionId: string, day: string) {
  return yearOn(await exec.select().from(academicYear).where(eq(academicYear.institutionId, institutionId)), day);
}
export type SeriesYear = NonNullable<Awaited<ReturnType<typeof seriesYear>>>;

/** Number `n` of a year's series as printed; {T} is the term of `day`. Null when the format cannot print it. */
export const printNumber = (format: string, year: SeriesYear, day: string, n: number) =>
  renderNumber(format, Number(year.startDate.slice(0, 4)), termOf(day, year), n);

/**
 * The number the next take on this day would issue (screen 10's "Next", F7), without writing: the year's counter plus
 * one, never below its first number, or the first number with no counter yet. Null when none is left.
 */
export async function nextNumber(year: SeriesYear, kind: NumberKind, day: string) {
  const [r] = await db()
    .select({ format: SERIES[kind].format, last: numberCounter.last })
    .from(institution)
    .leftJoin(numberCounter, and(eq(numberCounter.academicYearId, year.id), eq(numberCounter.kind, kind)))
    .where(eq(institution.id, year.institutionId));
  return r ? printNumber(r.format, year, day, Math.max((r.last ?? 0) + 1, year[SERIES[kind].first])) : null;
}
