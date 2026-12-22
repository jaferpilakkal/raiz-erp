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
  /** The months skipped from this line: put back, they are billed on it again. They follow a new area as the others do. */
  skippedMask: number;
  /** Taken off before approval: it bills nothing, whatever its months say. */
  isRemoved: boolean;
};

export type BusChange =
  /** Every month still billed from `from` on moves to the area; a skipped month stays skipped. */
  | { kind: "area"; areaId: string; monthly: Aed; from: number }
  /** Nothing after the month `last`; null: never rode, so nothing at all (gap 15). */
  | { kind: "stop"; last: number | null }
  /** The months from `from` on that are ridden. One put back goes to the line it was skipped from, else to the area's. */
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
  const union = (of: (l: BusLine) => number) => lines.reduce((mask, l) => mask | of(l), 0);
  const back = (l: BusLine) => (keeps ? l.skippedMask & window & ticks & ~ridden : 0);
  const stays = (l: BusLine) => (keeps ? own(l) & window & ticks : 0) | back(l);
  const toArea = ticks & ~union(stays);
  // what is skipped in the window after the change: with a new area the months skipped before go to it
  const skipped = (l: BusLine) => (l.skippedMask & ~window) | (keeps ? (own(l) | l.skippedMask) & window & ~ticks : 0);
  const skippedToArea = change.kind === "area" ? union((l) => l.skippedMask) & window & ~ticks : 0;
  const isTarget = (l: BusLine) => change.kind !== "stop" && l.areaId === change.areaId;

  const after = lines.map((l) => {
    const monthMask = (own(l) & ~window) | stays(l) | (isTarget(l) ? toArea : 0);
    const skippedMask = skipped(l) | (isTarget(l) ? skippedToArea : 0);
    // a removed line that bills nothing stays as it was
    return l.isRemoved && !monthMask ? { ...l, skippedMask } : { ...l, monthMask, skippedMask, isRemoved: false };
  });
  if (change.kind !== "stop" && (toArea || skippedToArea) && !lines.some(isTarget))
    after.push({
      areaId: change.areaId,
      amount: change.monthly,
      monthMask: toArea,
      monthAmounts: null,
      skippedMask: skippedToArea,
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
