// The year's transport facts the enrolment holds (DR-07), worked out from the plan's transport lines. The migration
// `s3_area` filled them by the same rules (tests/int/transport-area-fill.test.ts holds the two together).
import { billedMonths, bitsOf, monthAt, type FeeYear } from "@/lib/fees/terms";

export type TransportLine = {
  kind: string;
  areaId: string | null;
  monthMask: number;
  untickedMask?: number | null;
  isRemoved: boolean;
};

const lastDayOf = (month: string) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);

/**
 * The area ridden last, and the last day when the ticks end before the year's last billed month. Null without a billed
 * line: that never says a child does not use transport (one may ride unbilled), so the enrolment keeps what it has.
 */
export function transportFacts(year: FeeYear, lines: TransportLine[]) {
  const billed = billedMonths(year.termMonths);
  const last = lines
    .filter((l) => l.kind === "transport" && !l.isRemoved)
    // the months a withdrawal took off count as ticked: a withdrawal is no stop
    .map((l) => ({ areaId: l.areaId!, ticked: (l.monthMask | (l.untickedMask ?? 0)) & billed }))
    .filter((l) => l.ticked)
    .map((l) => ({ areaId: l.areaId, month: bitsOf(l.ticked).at(-1)! }))
    .sort((a, b) => b.month - a.month || (a.areaId < b.areaId ? -1 : 1))[0];
  if (!last) return null;
  return {
    areaId: last.areaId,
    transportOptIn: true,
    transportUntil: last.month < bitsOf(billed).at(-1)! ? lastDayOf(monthAt(last.month, year.startDate)) : null,
  };
}
