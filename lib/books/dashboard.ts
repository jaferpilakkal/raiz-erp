// The Accounts dashboard (A1): what waits for the accountant, and the figures from sums and open items. Pure: no I/O.
import { formatDate, formatFils, formatMonth } from "@/lib/format";
import { daysAfter } from "@/lib/hr/days";
import { monthEnd, nextMonth } from "./dates";
import { differencesText, type Difference } from "./day";
import type { Owed } from "./owed";
import { includingVat, type Sum } from "./reports";
import type { AccountKey } from "./rules";
import { daysTo, isLate, oldest, WAITING_KEYS, type Waiting } from "./waiting";

/** A bill shows this many days before it is due, a person's balance once it is this old (§2.12). */
const BILL_AHEAD = 7;
const PERSON_AFTER = 30;

/** What one institution's books hold that somebody may have to act on. */
export type Pending = {
  institutionId: string;
  waiting: Waiting[];
  toCheck: { fils: number }[];
  /** Salary advances HR added that nobody has paid out. */
  advances: { id: string; who: string; fils: number }[];
  /** The salaries HR finalized that nobody has paid. */
  salaries: ToPay[];
  owed: Owed[];
  /** The first day before today with something to count that nobody has closed. */
  openDay: string | null;
  /** The counts with a cash difference, which wait for the super admin: each stands in place of its day. */
  counts: { day: string; differences: Difference[] }[];
  /** The month after the last closed one. */
  openMonth: string;
  banks: { id: string; name: string; next: string | null }[];
  /** What the other institution entered in these books and nobody here has looked at (DR-80). */
  entered: { id: string; by: string; kind: string; what: string; fils: number; on: string }[];
};
export type Action = {
  tag: string;
  role: "danger" | "warning" | "neutral";
  text: string;
  link: string;
} & ({ href: string } | { look: { institutionId: string; entryId: string; month: string } });

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
const sum = (of: { fils: number }[]) => of.reduce((t, o) => t + o.fils, 0);
export const due = (n: number): Pick<Action, "tag" | "role"> =>
  n < 0
    ? { tag: "Late", role: "danger" }
    : n < 2
      ? { tag: n ? "Tomorrow" : "Today", role: "warning" }
      : { tag: days(n), role: "neutral" };

/** A month's salaries, or one person's last salary, as `salariesToPay` reads them. */
type ToPay = { id: string; month: string; who: string | null; lastDay: string | null; bank: number; hand: number };
/** What is to pay, and the last day the law allows: the 1st of the next month, or 14 days after somebody's last day. */
export const salaryToPay = (s: ToPay) => ({
  text: `${s.who ? `Last salary to pay: ${s.who}` : `Salaries to pay: ${formatMonth(s.month)}`}, ${formatFils(s.bank + s.hand)}`,
  dueOn: s.lastDay ? daysAfter(s.lastDay, 14) : `${nextMonth(s.month)}-01`,
});

/** The work queue: a line is there as long as its cause is, what is late first. */
export function needsAction(p: Pending, names: Partial<Record<AccountKey, string>>, today: string): Action[] {
  const to = (screen: string, more: Record<string, string> = {}) =>
    `/accounts/${screen}?${new URLSearchParams({ institution: p.institutionId, ...more })}`;
  const open = { tag: "Open", role: "neutral" } as const;
  const list: Action[] = [];

  for (const key of WAITING_KEYS) {
    const late = oldest(
      p.waiting.filter((w) => w.key === key && w.fils > 0 && isLate(w, today)),
      today,
    );
    if (late.days !== null)
      list.push({ ...due(-1), text: `${names[key]} for ${days(late.days)}: ${formatFils(late.fils)}`, link: "Settle", href: to("on-its-way") }); // prettier-ignore
  }
  const close = (day: string, text: string) =>
    list.push({
      ...due(daysTo(today, day) > 1 ? -1 : 0),
      text: `${formatDate(day)} ${text}`,
      link: "Day close",
      href: to("day-close", { day }),
    });
  if (p.openDay && !p.counts.some((c) => c.day === p.openDay)) close(p.openDay, "is not closed");
  for (const c of p.counts) close(c.day, `sent to super admin: ${differencesText(c.differences)}`);
  for (const a of p.advances)
    list.push({ ...due(0), text: `Salary advance to pay out: ${a.who}, ${formatFils(a.fils)}`, link: "Pay out", href: to("owed", { pay: a.id }) }); // prettier-ignore
  for (const s of p.salaries) {
    const { text, dueOn } = salaryToPay(s);
    list.push({ ...due(daysTo(dueOn, today)), text, link: "Pay", href: to("owed", { salary: s.id }) });
  }
  const bills = p.owed.filter((o) => o.key === "bills" && o.dueOn && daysTo(o.dueOn, today) <= BILL_AHEAD);
  for (const b of bills.sort((a, z) => a.dueOn!.localeCompare(z.dueOn!)))
    list.push({
      ...due(daysTo(b.dueOn!, today)),
      text: `Bill due ${formatDate(b.dueOn!)}: ${b.who}, ${formatFils(Math.abs(b.fils))}`,
      link: "Pay",
      href: to("add", { form: "pay_bill" }),
    });
  for (const e of p.entered) {
    const did = e.kind === "reversal" ? `reversed ${e.what}` : e.kind === "transfer_in" ? "sent a transfer" : `paid for ${e.what}`; // prettier-ignore
    list.push({
      ...{ tag: "Check", role: "warning" },
      text: `Entered by the other institution: ${e.by} ${did}, ${formatFils(e.fils)}, ${formatDate(e.on)}`,
      link: "Look",
      look: { institutionId: p.institutionId, entryId: e.id, month: e.on.slice(0, 7) },
    });
  }
  if (p.toCheck.length) {
    const n = p.toCheck.length;
    const fils = p.toCheck.reduce((t, c) => t + Math.abs(c.fils), 0);
    list.push({ ...open, text: `${n} item${n === 1 ? "" : "s"} in To check: ${formatFils(fils)} not explained`, link: "Look", href: to("on-its-way") }); // prettier-ignore
  }
  for (const o of p.owed.filter((o) => o.key === "people_owe" || o.key === "owe_people")) {
    const age = daysTo(today, o.openedOn);
    const what = `${formatFils(Math.abs(o.fils))} (${o.what})`;
    if (age > PERSON_AFTER)
      list.push({
        ...{ tag: days(age), role: "neutral" },
        text: o.key === "people_owe" ? `${o.who} owes ${what}` : `The school owes ${o.who} ${what}`,
        link: "Look",
        href: to("owed"),
      });
  }
  const month = today.slice(0, 7);
  for (const b of p.banks)
    if (b.next && b.next < month)
      list.push({ ...open, text: `${b.name} is not matched for ${formatMonth(b.next)}`, link: "Bank match", href: to("month-close", { account: b.id, month: b.next }) }); // prettier-ignore
  if (p.openMonth < month)
    list.push({ ...open, text: `${formatMonth(p.openMonth)} is not closed`, link: "Month close", href: to("month-close") }); // prettier-ignore
  return lateFirst(list);
}
export const lateFirst = <A extends Pick<Action, "role">>(list: A[]) => [
  ...list.filter((a) => a.role === "danger"),
  ...list.filter((a) => a.role !== "danger"),
];

export type Result = { income: number; expenses: number; left: number };
/** The figures switched to Without VAT, each on its own; the others have the VAT in them. */
export type WithoutVat = Partial<Record<keyof Result, boolean>>;
/** Income, expenses and what is left of them; the sums are those of the days asked about. */
export function resultOf(sums: Sum[], without: WithoutVat = {}): Result {
  const read = (of: Sum[]): Result => {
    const income = 0 - sum(of.filter((s) => s.type === "income"));
    const expenses = sum(of.filter((s) => s.type === "expense"));
    return { income, expenses, left: income - expenses };
  };
  const [plain, vatIn] = [read(sums), read(includingVat(sums))];
  const one = (k: keyof Result) => (without[k] ? plain : vatIn)[k];
  return { income: one("income"), expenses: one("expenses"), left: one("left") };
}

/** The same for each month from one day to another: "Sep", and "Oct so far" while it runs. */
export function resultByMonth(sums: Sum[], from: string, to: string, without?: WithoutVat) {
  const months: (Result & { month: string; soFar: boolean })[] = [];
  for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = nextMonth(month))
    months.push({ month, soFar: to < monthEnd(month), ...resultOf(sums.filter((s) => s.month === month), without) }); // prettier-ignore
  return months;
}

const KINDS: Record<"to" | "by", [AccountKey, string][]> = {
  to: [["other_owes", ""], ["people_owe", "People"], ["customers", "Customers"], ["deposits_paid", "Deposits paid"]], // prettier-ignore
  by: [["owe_other", ""], ["bills", "Suppliers"], ["deposits_held", "Deposits held"], ["owe_people", "People"], ["salaries_to_pay", "Salaries to pay"]], // prettier-ignore
};
/**
 * What is owed on one side, by kind; the other institution by its name. Of several institutions together, what they owe
 * each other is left out as far as both books say so. `items` are those of both sides.
 */
export function owedByKind(items: Owed[], side: "to" | "by", together = false): { label: string; fils: number }[] {
  const of = (key: AccountKey) => items.filter((o) => o.key === key);
  const shared = together ? Math.max(Math.min(sum(of("other_owes")), 0 - sum(of("owe_other"))), 0) : 0;
  return KINDS[side]
    .map(([key, label]) => ({
      label: label || (of(key)[0]?.who ?? ""),
      fils: Math.abs(sum(of(key))) - (label ? 0 : shared),
    }))
    .filter((k) => k.fils !== 0);
}
