import { and, eq } from "drizzle-orm";
import { renderNumber } from "@/lib/applications/admission-no";
import { db } from "@/lib/db/client";
import { academicYear, institution, numberCounter } from "@/lib/db/schema";
import { termOf } from "@/lib/fees/terms";
import { feeYearColumns } from "./fee-plan";

export type NumberKind = "receipt" | "credit_note";

/** The institution's format and first number for a kind of number (screen 10's Receipts box). */
export const numberColumns = (kind: NumberKind) =>
  kind === "receipt"
    ? { format: institution.receiptNoFormat, start: institution.receiptNoStart }
    : { format: institution.creditNoteFormat, start: institution.creditNoteStart };

/**
 * The number the next take would issue (screen 10's "Next", F7), without writing: the counter plus one, never below
 * the first number, or the first number with no counter yet; {T} is the term of `today`. Null when none is left.
 */
export async function nextNumber(institutionId: string, kind: NumberKind, yearId: string, today: string) {
  const { format, start } = numberColumns(kind);
  const [r] = await db()
    .select({ format, start, year: feeYearColumns, last: numberCounter.last })
    .from(institution)
    .innerJoin(academicYear, eq(academicYear.id, yearId))
    .leftJoin(
      numberCounter,
      and(
        eq(numberCounter.institutionId, institution.id),
        eq(numberCounter.kind, kind),
        eq(numberCounter.academicYearId, academicYear.id),
      ),
    )
    .where(eq(institution.id, institutionId));
  if (!r) return null;
  const n = Math.max((r.last ?? 0) + 1, r.start);
  return renderNumber(r.format, Number(r.year.startDate.slice(0, 4)), termOf(today, r.year), n);
}
