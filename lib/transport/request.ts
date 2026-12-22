// What a parent's request still changes when it is answered (R8; gap 16), pure: the Accept window shows it and the save
// makes it, so both say the same. A month that has passed while the request waited is left as it was.
import { billedMonths, bitsOf, monthOf } from "@/lib/fees/terms";
import type { BusChange } from "./change";
import { addMonths, lastOf, neverOpen, openMonths, usesOn, type ChildMonths } from "./months";

export type RequestKind = "start" | "stop" | "skip";

/** `months` as the request keeps them: those to ride (start), to skip (skip), or that come off, the first one on (stop). */
export type Asked = { kind: RequestKind; months: number; areaId: string | null };

const maskOf = (bits: number[]) => bits.reduce((m, b) => m | (1 << b), 0);

/**
 * The change, as PR 4's own save takes it; `months` are those ridden, skipped or without transport after it, and `bus` what it does to the fee lines
 * at `monthly`. Null: nothing is left to change. A child's `areaId` is the one they ride from.
 */
export function requestChange(asked: Asked, c: ChildMonths & { areaId: string | null }, now: string, monthly = 0) {
  if (asked.kind === "start") {
    const months = asked.months & maskOf(addMonths(c, now) ?? []);
    if (!months) return null;
    const bus: BusChange = { kind: "add", areaId: asked.areaId!, monthly, ticks: months };
    return { kind: "start" as const, months, bus };
  }
  if (!usesOn(c, now) || c.unbilled) return null;

  if (asked.kind === "skip") {
    const open = openMonths(c, now, true).filter((b) => !c.until || lastOf(c, b) <= c.until);
    const mask = maskOf(open);
    const months = asked.months & mask & c.ticks;
    if (!months) return null;
    /** What stays on of the months the save looks at. */
    const on = c.ticks & mask & ~months;
    const ticks = on | (c.ticks & ~mask);
    const bus: BusChange = { kind: "months", areaId: c.areaId!, monthly, from: open[0]!, ticks };
    return { kind: "skip" as const, months, on, bus };
  }

  // this month is billed: it is the last one ridden when the first one asked for has come
  const cur = monthOf(now, c.year.startDate);
  const first = bitsOf(asked.months)[0]!;
  const billed = bitsOf(billedMonths(c.year.termMonths));
  const before = billed.filter((b) => b < Math.max(first, cur + 1)).at(-1);
  const ridden = bitsOf(c.ticks)[0];
  const never = neverOpen(c, now) && (before === undefined || before < ridden!);
  // the child's ride ends before then already, or no month comes after it
  if (!never && (before === undefined || before === billed.at(-1) || (c.until && lastOf(c, before) >= c.until)))
    return null;
  const last = never ? null : before!;
  const after = billed.filter((b) => (last === null ? b >= ridden! : b > last));
  const months = maskOf(after); // also those skipped before: the bus comes in none of them
  const bus: BusChange = { kind: "stop", last };
  return { kind: "stop" as const, months, last, bus };
}
