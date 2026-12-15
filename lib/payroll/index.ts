// The month's salary of one person, worked out from their records (plan M18, decisions 3 to 5). Pure, in fils. The
// draft on the screen and Finalize use this same function, so what HR saw is what is fixed.
import { nextMonth } from "@/lib/books/dates";
import { formatDate, formatFils, formatMonth } from "@/lib/format";
import { employedIn, paidDays, workingDays, type Holiday } from "@/lib/hr/days";
import { UNPAID_FROM } from "@/lib/hr/labels";

/** A salary "from" a month, in whole dirhams. */
export type Salary = { from: string; basic: number; allowances: readonly { name: string; amount: number }[] };
export type UnpaidFrom = "total" | "allowances" | "basic";
export type Leave = {
  id: string;
  from: string;
  to: string;
  half: boolean;
  /** null: nobody verified it yet, and it counts as unpaid, off basic. */
  decision: "paid_medical" | "paid_special" | "unpaid" | null;
  unpaidFrom: UnpaidFrom | null;
  /** Entered by mistake: what it took off comes back. */
  removed: boolean;
};
export type Adjustment = { id: string; kind: "bonus" | "deduction" | "arrear"; fils: number; what: string };
export type Advance = {
  id: string;
  /** The day it was paid out, or added while it waits for that. */
  on: string;
  fils: number;
  months: number;
  first: string;
  /** Taken back by the months finalized so far. */
  taken: number;
  /** Still owed: less than `fils - taken` when the person paid some of it back themselves. */
  owed: number;
};
/** What a finalized line settled: the pay for the days employed in a month (`leaveId` null), or one leave's days in it. */
export type Part = { month: string; leaveId: string | null; fils: number };

export type Person = {
  joined: string;
  lastDay: string | null;
  salary: readonly Salary[];
  leaves: readonly Leave[];
  /** Of this month only. */
  adjustments: readonly Adjustment[];
  advances: readonly Advance[];
  settled: readonly Part[];
  /** Left over from their last finalized month, 0 or less. */
  carried: number;
};
export type Month = {
  month: string;
  /** The first month the institution finalized here, or this one. */
  first: string;
  holidays: readonly Holiday[];
  /** One person's last salary: all that is left of an advance comes off. */
  last?: boolean;
};

export type Column = "basic" | "allowances" | "leave" | "bonus" | "deduction" | "arrears" | "advance";
/** One thing a figure is made of: what the slip prints, and the sum behind it. */
export type Item = { column: Column; what: string; how?: string; fils: number; ref?: string };
export type Line = Record<Column, number> & {
  /** The month's pay, before an advance comes off; never below 0. */
  pay: number;
  net: number;
  /** Below 0: what the next month takes off first. */
  carried: number;
  /** Days worked, of 30: the days employed less unpaid leave (the slip's "Worked days"). */
  days: number;
  items: Item[];
  parts: Part[];
  advances: { id: string; fils: number }[];
};

/** n ÷ d, halves up. Never negative here. */
const share = (n: number, d: number) => Math.floor((2 * n + d) / (2 * d));
const aed = (n: number) => n.toLocaleString("en-US");
const sum = (list: readonly { fils: number }[]) => list.reduce((s, x) => s + x.fils, 0);

/** The salary a month is paid on: the newest that starts in or before it. */
export function salaryIn(month: string, salary: readonly Salary[]): Salary {
  const sorted = [...salary].sort((a, b) => a.from.localeCompare(b.from));
  return sorted.findLast((s) => s.from <= month) ?? sorted[0];
}
export const allowancesOf = (s: Salary) => s.allowances.reduce((n, a) => n + a.amount, 0);

/** Basic and allowances for the days employed: the total is rounded first, the last allowance takes the rest. */
function payFor(
  month: string,
  p: Person,
): { days: number; basic: number; allowances: { name: string; fils: number }[] } {
  const days = paidDays(month, p.joined, p.lastDay);
  const s = salaryIn(month, p.salary);
  const part = (amount: number) => share(amount * 100 * days, 30);
  const basic = part(s.basic);
  let rest = part(s.basic + allowancesOf(s)) - basic;
  const paid = s.allowances.filter((a) => a.amount > 0);
  return {
    days,
    basic,
    allowances: paid.map((a, i) => {
      const fils = i === paid.length - 1 ? rest : part(a.amount);
      rest -= fils;
      return { name: a.name, fils };
    }),
  };
}

/** What a leave takes off one month, 0 or more, with the sum behind it. Null: none of its working days are in it. */
function leaveIn(month: string, leave: Leave, p: Person, holidays: readonly Holiday[]) {
  const employed = employedIn(month, p.joined, p.lastDay);
  if (!employed) return null;
  const from = leave.from > employed.from ? leave.from : employed.from;
  const to = leave.to < employed.to ? leave.to : employed.to;
  const days = workingDays(from, to, holidays);
  if (!days) return null;
  const s = salaryIn(month, p.salary);
  const off = leave.decision === null ? "basic" : leave.unpaidFrom;
  const base = off === "basic" ? s.basic : off === "allowances" ? allowancesOf(s) : s.basic + allowancesOf(s);
  const unpaid = !leave.removed && off !== null;
  return {
    days,
    unpaid,
    fils: unpaid ? share(base * 100 * (leave.half ? 1 : 2 * days), 60) : 0,
    how: unpaid ? `off ${UNPAID_FROM[off]}: ${aed(base)} ÷ ${leave.half ? 60 : 30}${leave.half || days === 1 ? "" : ` × ${days}`}` : "", // prettier-ignore
  };
}
const daysText = (leave: Leave, days: number) => (leave.half ? "half a day" : days === 1 ? "1 day" : `${days} days`);

/** A month not finalized for this person, worked out from the records as they stand now. */
export function salaryLine(p: Person, { month, first, holidays, last }: Month): Line {
  const items: Item[] = [];
  const parts: Part[] = [];

  const pay = payFor(month, p);
  const s = salaryIn(month, p.salary);
  const short = pay.days < 30 ? ` ÷ 30 × ${pay.days} days` : "";
  items.push({ column: "basic", what: "Basic salary", fils: pay.basic, ...(short && { how: aed(s.basic) + short }) });
  for (const a of pay.allowances) items.push({ column: "allowances", what: a.name, fils: a.fils });
  parts.push({ month, leaveId: null, fils: pay.basic + sum(pay.allowances) });

  let days = pay.days;
  for (const leave of p.leaves) {
    const l = leaveIn(month, leave, p, holidays);
    if (l?.unpaid) days -= leave.half ? 0.5 : l.days; // also when the part it is off is 0
    if (!l?.fils) continue;
    items.push({ column: "leave", what: `Unpaid leave, ${daysText(leave, l.days)}`, how: l.how, fils: -l.fils, ref: leave.id }); // prettier-ignore
    parts.push({ month, leaveId: leave.id, fils: -l.fils });
  }

  // an arrear is what an earlier month should have come to, as the records stand now, less what was settled
  const start = p.joined.slice(0, 7) > first ? p.joined.slice(0, 7) : first;
  for (let m = start; m < month; m = nextMonth(m)) {
    const settled = p.settled.filter((x) => x.month === m);
    const due = payFor(m, p);
    const paid = sum(settled.filter((x) => x.leaveId === null));
    const late = due.basic + sum(due.allowances) - paid;
    if (late) {
      const how = paid ? `${due.days} days employed, ${formatFils(paid)} was paid` : `${due.days} days, finalized without them`; // prettier-ignore
      items.push({ column: "arrears", what: `Salary of ${formatMonth(m)}`, how, fils: late });
      parts.push({ month: m, leaveId: null, fils: late });
    }
    for (const leave of p.leaves) {
      const l = leaveIn(m, leave, p, holidays);
      const fils = -(l?.fils ?? 0) - sum(settled.filter((x) => x.leaveId === leave.id));
      if (!fils) continue;
      items.push({
        column: "arrears",
        what: `Leave of ${formatDate(leave.from)}`,
        how: l?.how || "paid after all",
        fils,
        ref: leave.id,
      });
      parts.push({ month: m, leaveId: leave.id, fils });
    }
  }
  if (p.carried) items.push({ column: "arrears", what: "Left over from the month before", fils: p.carried });

  for (const a of p.adjustments) {
    const column = a.kind === "arrear" ? "arrears" : a.kind;
    items.push({ column, what: a.what, fils: a.kind === "deduction" ? -a.fils : a.fils, ref: a.id });
  }

  const of = (column: Column) => sum(items.filter((i) => i.column === column));
  const raw = sum(items);
  const total = Math.max(0, raw);

  const advances: Line["advances"] = [];
  let room = total;
  for (const a of p.advances) {
    if (a.first > month && !last) continue;
    let turn = 1;
    for (let m = a.first; m < month && turn < a.months; m = nextMonth(m)) turn++;
    if (last) turn = a.months;
    const due = Math.min(share(a.fils * turn, a.months) - a.taken, a.owed); // with what an earlier pay could not cover
    const fils = Math.min(Math.max(due, 0), room);
    if (!fils) continue;
    room -= fils;
    advances.push({ id: a.id, fils });
    // an advance over more months is a loan (H9); the owner's words, 15 Dec 2026
    const what = a.months > 1 ? "Loan repayment" : "Advance repayment";
    const how = `advance of ${formatDate(a.on)}${a.months > 1 ? `, part ${turn} of ${a.months}` : ""}`;
    items.push({ column: "advance", what, how, fils: -fils, ref: a.id });
  }

  return {
    basic: of("basic"),
    allowances: of("allowances"),
    leave: of("leave"),
    bonus: of("bonus"),
    deduction: of("deduction"),
    arrears: of("arrears"),
    advance: of("advance"),
    pay: total,
    net: room,
    carried: Math.min(0, raw),
    days: Math.max(0, days),
    items,
    parts,
    advances,
  };
}

/** Receives less than 85% of the month's pay: under the law that counts as not paid (remaining-portals §3.6). */
export const below85 = (l: { pay: number; net: number }) => l.net * 100 < l.pay * 85;

/** The figures of the sheet in the drawing's order (H7), and what each one's dialog calls it. */
export const FIGURES = [
  ["basic", "Basic", "basic salary"],
  ["allowances", "Allowances", "allowances"],
  ["leave", "Unpaid leave", "unpaid leave"],
  ["bonus", "Bonus", "bonus"],
  ["deduction", "Deduction", "deduction"],
  ["arrears", "Arrears", "arrears"],
  ["pay", "Gross pay", "gross pay"],
  ["advance", "Advance repayment", "advance repayment"],
  ["net", "Net pay", "net pay"],
] as const satisfies readonly [keyof Line, string, string][];
