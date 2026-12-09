// The chart components' arithmetic, pure (no I/O): shares that add up to 100, ring arcs, compact labels.

/** A segment's share of the whole, whole percents that add up to exactly 100 (largest remainder). All zero for no data. */
export function percents(values: readonly number[]): number[] {
  const total = values.reduce((s, v) => s + Math.max(v, 0), 0);
  if (total <= 0) return values.map(() => 0);
  const exact = values.map((v) => (Math.max(v, 0) / total) * 100);
  const out = exact.map(Math.floor);
  let left = 100 - out.reduce((s, v) => s + v, 0);
  const remainder = (i: number) => exact[i]! - Math.floor(exact[i]!);
  [...exact.keys()]
    .sort((a, b) => remainder(b) - remainder(a) || a - b)
    .forEach((i) => {
      if (left > 0) {
        out[i]!++;
        left--;
      }
    });
  return out;
}

/** One value's share of a total, a whole percent (a bar's own, not forced to add up). */
export const sharePercent = (value: number, total: number) => (total > 0 ? Math.round((value / total) * 100) : 0);

/**
 * A ring drawn as arcs on a circle of circumference 100: each arc's `length` and where it `start`s. The lengths add up to
 * 100 for any data with a positive total, and to 0 for none.
 */
export function ringArcs(values: readonly number[]): { start: number; length: number }[] {
  const total = values.reduce((s, v) => s + Math.max(v, 0), 0);
  let start = 0;
  return values.map((v) => {
    const length = total > 0 ? (Math.max(v, 0) / total) * 100 : 0;
    const arc = { start, length };
    start += length;
    return arc;
  });
}

/** A column's label, short: 950, 12.3k, 1.2M (the full figure is in the table beside it). */
export function compact(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (a < 1000) return `${sign}${a}`;
  if (a < 999_950) return `${sign}${Math.round(a / 100) / 10}k`;
  return `${sign}${Math.round(a / 100_000) / 10}M`;
}
