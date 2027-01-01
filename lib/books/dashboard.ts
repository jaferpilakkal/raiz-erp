// The Accounts dashboard (A1): what waits for the accountant, and the chart's months. Pure: no I/O.
import { formatDate, formatFils, formatMonth } from "@/lib/format";
import { daysAfter } from "@/lib/hr/days";
import { nextMonth } from "./dates";
import { differencesText, type Difference } from "./day";
import type { Owed } from "./owed";
import { includingVat, type Sum } from "./reports";
import { daysTo, isLate, WAITING_KEYS, type Waiting, type WaitingKey } from "./waiting";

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
  /** The first day with something to count that nobody has closed. */
  openDay: string | null;
  /** The counts with a cash difference, which wait for the super admin: each stands in place of its day. */
  counts: { day: string; differences: Difference[] }[];
  /** The month after the last closed one. */
  openMonth: string;
  banks: { id: string; name: string; next: string | null }[];
  /** What the other institution entered in these books and nobody here has looked at (DR-80). */
  entered: { id: string; by: string; kind: string; what: string; fils: number; on: string }[];
};
/** A line of Tasks. `when` is the day or month it is about or due; empty where the details say it. */
export type Task = {
  task: string;
  details: string;
  when: string;
  late: boolean;
  link: "Settle" | "Close" | "View" | "Pay" | "Resolve" | "Reconcile";
} & ({ href: string } | { look: { institutionId: string; entryId: string; month: string } });

const SETTLEMENT: Record<WaitingKey, string> = {
  card_waiting: "POS settlement",
  nomod_waiting: "Nomod settlement",
  cheque_waiting: "Cheque settlement",
};
const sum = (of: { fils: number }[]) => of.reduce((t, o) => t + o.fils, 0);

/** A month's salaries, or one person's last salary, as `salariesToPay` reads them. */
type ToPay = { id: string; month: string; who: string | null; lastDay: string | null; bank: number; hand: number };
/** What is to pay, and the last day the law allows: the 1st of the next month, or 14 days after somebody's last day. */
export const salaryToPay = (s: ToPay) => ({
  task: s.who ? "Last salary" : "Salaries",
  details: `${s.who ?? formatMonth(s.month)}, ${formatFils(s.bank + s.hand)}`,
  dueOn: s.lastDay ? daysAfter(s.lastDay, 14) : `${nextMonth(s.month)}-01`,
});

/** The work queue: a line is there as long as its cause is, what is late first. */
export function tasksOf(p: Pending, today: string): Task[] {
  const to = (screen: string, more: Record<string, string> = {}) =>
    `/accounts/${screen}?${new URLSearchParams({ institution: p.institutionId, ...more })}`;
  const due = (day: string) => ({ when: day === today ? "Today" : formatDate(day), late: day < today });
  const list: Task[] = [];

  for (const key of WAITING_KEYS) {
    const late = p.waiting.filter((w) => w.key === key && w.fils > 0 && isLate(w, today));
    const [first] = late.map((w) => w.day).sort();
    if (first)
      list.push({ task: SETTLEMENT[key], details: formatFils(sum(late)), when: formatDate(first), late: true, link: "Settle", href: to("on-its-way") }); // prettier-ignore
  }
  // yesterday is closed today, if it was not in the evening
  const close = (day: string, link: "Close" | "View", sent = "") => {
    const late = daysTo(today, day) > 1;
    list.push({ task: "Day close", details: formatDate(day) + sent, when: late ? "" : "Today", late, link, href: to("day-close", { day }) }); // prettier-ignore
  };
  if (p.openDay && !p.counts.some((c) => c.day === p.openDay)) close(p.openDay, "Close");
  for (const c of p.counts) close(c.day, "View", `, sent to super admin: ${differencesText(c.differences)}`);
  for (const a of p.advances)
    list.push({ task: "Salary advance", details: `${a.who}, ${formatFils(a.fils)}`, ...due(today), link: "Pay", href: to("owed", { pay: a.id }) }); // prettier-ignore
  for (const s of p.salaries) {
    const { dueOn, ...said } = salaryToPay(s);
    list.push({ ...said, ...due(dueOn), link: "Pay", href: to("owed", { salary: s.id }) });
  }
  const who = (o: Owed) => `${o.who}, ${formatFils(Math.abs(o.fils))}`;
  const bills = p.owed.filter((o) => o.key === "bills" && o.dueOn && daysTo(o.dueOn, today) <= BILL_AHEAD);
  for (const b of bills.sort((a, z) => a.dueOn!.localeCompare(z.dueOn!)))
    list.push({ task: "Bill payment", details: who(b), ...due(b.dueOn!), link: "Pay", href: to("add", { form: "pay_bill" }) }); // prettier-ignore
  for (const e of p.entered) {
    const did = e.kind === "reversal" ? `reversed ${e.what}` : e.kind === "transfer_in" ? "sent a transfer" : `paid for ${e.what}`; // prettier-ignore
    list.push({
      task: "Check entry",
      details: `${e.by}: ${did}, ${formatFils(e.fils)}`,
      when: formatDate(e.on),
      late: false,
      link: "View",
      look: { institutionId: p.institutionId, entryId: e.id, month: e.on.slice(0, 7) },
    });
  }
  const later = { when: "", late: false };
  if (p.toCheck.length) {
    const n = p.toCheck.length;
    const fils = p.toCheck.reduce((t, c) => t + Math.abs(c.fils), 0);
    list.push({ task: "Unmatched", details: `${n} item${n === 1 ? "" : "s"}, ${formatFils(fils)}`, ...later, link: "Resolve", href: to("on-its-way") }); // prettier-ignore
  }
  for (const o of p.owed.filter((o) => o.key === "people_owe" || o.key === "owe_people"))
    if (daysTo(today, o.openedOn) > PERSON_AFTER) {
      const task = o.key === "owe_people" ? "Repayment" : o.what === "Salary advance" ? o.what : "Cash advance";
      list.push({ task, details: who(o), when: formatDate(o.openedOn), late: false, link: "View", href: to("owed") });
    }
  const month = today.slice(0, 7);
  for (const b of p.banks)
    if (b.next && b.next < month)
      list.push({ task: "Bank reconciliation", details: b.name, when: formatMonth(b.next), late: false, link: "Reconcile", href: to("month-close", { account: b.id, month: b.next }) }); // prettier-ignore
  if (p.openMonth < month)
    list.push({ task: "Month close", details: formatMonth(p.openMonth), ...later, link: "Close", href: to("month-close") }); // prettier-ignore
  return lateFirst(list);
}
export const lateFirst = <T extends Pick<Task, "late">>(list: T[]) => [
  ...list.filter((t) => t.late),
  ...list.filter((t) => !t.late),
];

/** Income and expenses of each month from one day to another, the VAT in them. */
export function byMonth(sums: Sum[], from: string, to: string) {
  const all = includingVat(sums);
  const months: { month: string; income: number; expenses: number }[] = [];
  for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = nextMonth(month)) {
    const of = (type: Sum["type"]) => sum(all.filter((s) => s.month === month && s.type === type));
    months.push({ month, income: 0 - of("income"), expenses: of("expense") });
  }
  return months;
}
