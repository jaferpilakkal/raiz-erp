// What a change of a child's transport does to the plan's transport lines, pure (stage 3, decision 7): used by the
// window that shows it, by the save, and by the parents' pages of stage 4. Whole months, whole dirhams.
import { billedMonths, bitsOf, type FeeYear } from "@/lib/fees/terms";
import type { Aed } from "@/lib/fees";

/** One area's line, as the plan keeps it (ADR-006): one line for each area ever ridden in the year. */
export type BusLine = {
  areaId: string;
  /** For a month, unless the month has its own figure. */
  amount: Aed;
  monthMask: number;
  monthAmounts: (Aed | null)[] | null;
  /** Taken off before approval: it bills nothing, whatever its months say. */
  isRemoved: boolean;
};

export type BusChange =
  /** Every month still billed from `from` on moves to the area; a skipped month stays skipped. */
  | { kind: "area"; areaId: string; monthly: Aed; from: number }
  /** Nothing after the month `last`; null: never rode, so nothing at all (gap 15). */
  | { kind: "stop"; last: number | null }
  /** The months from `from` on that are ridden; one put back is the area's. */
  | { kind: "months"; areaId: string; monthly: Aed; from: number; ticks: number }
  /** A child without the bus gets these months. */
  | { kind: "add"; areaId: string; monthly: Aed; ticks: number };

const fromBit = (bit: number, billed: number) => bitsOf(billed).reduce((m, b) => (b >= bit ? m | (1 << b) : m), 0);

/**
 * The plan's transport lines after the change, a new area's line last, and the difference in dirhams for the year. A
 * line that comes back is billed at its own old price, and a line taken off is no longer marked so once it bills.
 */
export function transportChange(year: FeeYear, lines: readonly BusLine[], change: BusChange) {
  const billed = billedMonths(year.termMonths);
  const own = (l: BusLine) => (l.isRemoved ? 0 : l.monthMask & billed);
  const ridden = lines.reduce((mask, l) => mask | own(l), 0);

  // the months the change is about, those of them ridden after it, and whether a month keeps the line it is on
  const [window, ticks, keeps] =
    change.kind === "area"
      ? [fromBit(change.from, billed), ridden & fromBit(change.from, billed), false]
      : change.kind === "stop"
        ? [change.last === null ? billed : fromBit(change.last + 1, billed), 0, false]
        : change.kind === "months"
          ? [fromBit(change.from, billed), change.ticks & fromBit(change.from, billed), true]
          : [change.ticks & billed, change.ticks & billed, false];
  const stays = (l: BusLine) => (keeps ? own(l) & window & ticks : 0);
  const placed = lines.reduce((mask, l) => mask | stays(l), 0);
  const toArea = ticks & ~placed;
  const areaId = change.kind === "stop" ? null : change.areaId;

  const after = lines.map((l) => {
    const monthMask = (own(l) & ~window) | stays(l) | (l.areaId === areaId ? toArea : 0);
    // a removed line that bills nothing stays as it was
    return l.isRemoved && !monthMask ? l : { ...l, monthMask, isRemoved: false };
  });
  if (change.kind !== "stop" && toArea && !lines.some((l) => l.areaId === areaId))
    after.push({
      areaId: change.areaId,
      amount: change.monthly,
      monthMask: toArea,
      monthAmounts: null,
      isRemoved: false,
    });

  const cost = (all: readonly BusLine[]) =>
    all.reduce((sum, l) => sum + bitsOf(own(l)).reduce((s, b) => s + (l.monthAmounts?.[b] ?? l.amount), 0), 0);
  return {
    lines: after,
    /** Months whose line, or whose being billed, the change moves. */
    moved: after.reduce((mask, l) => {
      const was = lines.find((x) => x.areaId === l.areaId);
      return mask | (own(l) ^ (was ? own(was) : 0));
    }, 0),
    difference: cost(after) - cost(lines),
  };
}
