// Which months of a child's year a change may still touch (gaps 2 and 15), pure: the windows, the saves and a parent's
// request (R8) ask the same.
import { billedMonths, bitsOf, monthAt, monthName, monthOf, type FeeYear } from "@/lib/fees/terms";

/** A child's year as these read it; `TransportChild` is one. */
export type ChildMonths = {
  year: FeeYear;
  /** The year's first day. */
  startDate: string;
  ticks: number;
  uses: boolean;
  until: string | null;
  status: string;
  unbilled: string | null;
};

/** On the bus list from approval until they leave or stop: whether on `day` this child still uses transport. */
export const usesOn = (c: Pick<ChildMonths, "uses" | "until" | "status">, day: string) =>
  c.uses && (c.status === "approved" || c.status === "enrolled") && (c.until === null || c.until >= day);

/** The first day of a billed month, or the year's own first day in its first month. */
export const firstOf = (c: Pick<ChildMonths, "year" | "startDate">, bit: number) => {
  const day = `${monthAt(bit, c.year.startDate)}-01`;
  return day > c.startDate ? day : c.startDate;
};
export const lastOf = (c: Pick<ChildMonths, "year">, bit: number) => {
  const month = monthAt(bit, c.year.startDate);
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
};

/** The billed months a change may touch: this month and the coming ones, or only the coming ones (gap 2). */
export const openMonths = (c: Pick<ChildMonths, "year">, now: string, coming = false) =>
  bitsOf(billedMonths(c.year.termMonths)).filter((b) => b >= monthOf(now, c.year.startDate) + (coming ? 1 : 0));

/**
 * The months Add student may give; null for a child who rides on. One whose stop is still to come may ride again after it,
 * so a family that thinks again need not wait for the last day.
 */
export function addMonths(c: ChildMonths, now: string): number[] | null {
  const open = openMonths(c, now);
  if (!usesOn(c, now) || c.unbilled) return open;
  return c.until ? open.filter((b) => firstOf(c, b) > c.until!) : null;
}

/** "None, never rode" stays open until the child's first billed month is over (gaps 2 and 15). */
export const neverOpen = (c: Pick<ChildMonths, "year" | "ticks">, now: string) =>
  !!c.ticks && monthOf(now, c.year.startDate) <= bitsOf(c.ticks)[0]!;

/** "November to March, May": runs of billed months in full. */
export function monthWords(mask: number, year: FeeYear) {
  const runs: number[][] = [];
  let open = false;
  for (const b of bitsOf(billedMonths(year.termMonths))) {
    const ticked = !!(mask & (1 << b));
    if (ticked && open) runs.at(-1)!.push(b);
    else if (ticked) runs.push([b]);
    open = ticked;
  }
  const name = (b: number) => monthName(b, year.startDate);
  return runs.map((r) => (r.length > 1 ? `${name(r[0]!)} to ${name(r.at(-1)!)}` : name(r[0]!))).join(", ");
}
