// What waits for HR (H1, remaining-portals §1.6): the dashboard's "Needs action", and through `at` the bell's items.
// A line is there as long as its cause is. Pure: no I/O.
import { due, type Action } from "@/lib/books/dashboard";
import { formatDate, formatMonth } from "@/lib/format";
import { daysAfter } from "./days";
import { daysLeft, expiryStep, leftText } from "./expiry";
import { FILE_LABEL, type StaffFileKind } from "./labels";

/** `at` is when it came up, so the bell knows what is new to whom. */
export type Need = Extract<Action, { href: string }> & { key: string; at: Date };

/** A person's document or contract with its last day. */
export type Ending = { employmentId: string; name: string; paper: StaffFileKind | "contract"; on: string };

export type HrOpen = {
  institutionId: string;
  ending: Ending[];
  /** The month to finalize next: null while there is nobody in it, or it is not time yet. */
  payroll: { month: string; lastWorkingDay: string | null } | null;
  unpaid: { month: string; at: Date }[];
  /** Who left and has not had their last salary; `finalizedAt` once only Paid is missing. */
  leavers: { id: string; name: string; lastDay: string; finalizedAt: Date | null }[];
  /** Moved here from the other institution, and still without a job or a salary: in no draft until HR completes it. */
  toComplete: { id: string; name: string; joinedOn: string; at: Date }[];
  leaves: { id: string; name: string; from: string; to: string; half: boolean; long: boolean; at: Date }[];
  toFinish: { id: string; name: string; filledBy: string | null; at: Date }[];
  /** A year since the last finished appraisal, or since joining. */
  noAppraisal: { name: string; last: string | null; due: string }[];
};

const NAMED = 3; // of those without an appraisal; the rest are a number
/** The start of a day in the UAE, which has no summer time. */
const start = (day: string) => new Date(`${day}T00:00:00+04:00`);
const paperName = (paper: Ending["paper"]) => {
  const label = paper === "contract" ? paper : FILE_LABEL[paper];
  return label.startsWith("Emirates") ? label : label[0].toLowerCase() + label.slice(1);
};
const late = { tag: "Late", role: "danger" } as const;
const notPaid = { tag: "Not paid", role: "warning" } as const;

/** What has ended, or ends within 60 days, the soonest first: the dashboard's lines and HR's email (§3.7). */
export const endingNeeds = (ending: Ending[], today: string): Need[] =>
  ending
    .filter((e) => leftText(today, e.on))
    .sort((a, b) => a.on.localeCompare(b.on))
    .map((e): Need => {
      const { role } = leftText(today, e.on)!;
      const left = daysLeft(today, e.on);
      return {
        key: `ends:${e.employmentId}:${e.paper}:${e.on}:${expiryStep(today, e.on)}`,
        at: start(left < 0 ? daysAfter(e.on, 1) : daysAfter(e.on, left <= 30 ? -30 : -60)),
        tag: left < 0 ? "Expired" : due(left).tag,
        role,
        text: `${e.name}'s ${paperName(e.paper)} ${left < 0 ? "ended" : "ends"} on ${formatDate(e.on)}`,
        link: "Open",
        href: `/hr/staff/${e.employmentId}`,
      };
    });

export function hrNeeds(o: HrOpen, today: string): Need[] {
  const to = (path: string, more: Record<string, string> = {}) =>
    `/hr/${path}?${new URLSearchParams({ institution: o.institutionId, ...more })}`;
  const ending = endingNeeds(o.ending, today);
  const list = ending.filter((e) => e.tag === "Expired");
  if (o.payroll) {
    const { month, lastWorkingDay: last } = o.payroll;
    const over = month < today.slice(0, 7);
    list.push({
      key: `payroll:${o.institutionId}:${month}`,
      at: start(`${month}-25`),
      ...(over || !last ? late : due(daysLeft(today, last))),
      text: `Finalize the salaries of ${formatMonth(month)}${last ? `. The last working day ${over ? "was" : "is"} ${formatDate(last)}` : ""}`,
      link: "Salaries",
      href: to("salaries", { month }),
    });
  }
  for (const u of o.unpaid)
    list.push({
      key: `unpaid:${o.institutionId}:${u.month}`,
      at: u.at,
      ...notPaid,
      text: `The salaries of ${formatMonth(u.month)} are not marked Paid yet`,
      link: "Salaries",
      href: to("salaries", { month: u.month }),
    });
  for (const l of o.leavers) {
    const by = daysAfter(l.lastDay, 14);
    list.push({
      key: `last:${l.id}:${l.lastDay}:${l.finalizedAt ? "paid" : "due"}`,
      at: l.finalizedAt ?? start(l.lastDay),
      ...(l.finalizedAt ? notPaid : due(daysLeft(today, by))),
      text: l.finalizedAt
        ? `${l.name}'s last salary is not marked Paid yet`
        : `${l.name}'s last salary is due by ${formatDate(by)} (left on ${formatDate(l.lastDay)})`,
      link: "Last salary",
      href: `/hr/staff/${l.id}/last-salary`,
    });
  }
  for (const c of o.toComplete)
    list.push({
      key: `complete:${c.id}`,
      at: c.at,
      tag: "To complete",
      role: "warning",
      text: `Complete the job and salary of ${c.name}, here from ${formatDate(c.joinedOn)}`,
      link: "Open",
      href: `/hr/staff/${c.id}`,
    });
  for (const l of [...o.leaves].sort((a, b) => a.from.localeCompare(b.from)))
    list.push({
      key: `leave:${l.id}`,
      at: l.at,
      tag: "To verify",
      role: "warning",
      text: `${l.long ? "Long leave" : "Leave"}: ${l.name}, ${formatDate(l.from)}${l.to === l.from ? "" : ` to ${formatDate(l.to)}`}${l.half ? ", half day" : ""}`,
      link: "Verify",
      href: to("leave", { from: l.from.slice(0, 7), leave: l.id }),
    });
  list.push(...ending.filter((e) => e.tag !== "Expired"));
  for (const a of o.toFinish)
    list.push({
      key: `finish:${a.id}:${a.at.getTime()}`,
      at: a.at,
      tag: "To finish",
      role: "warning",
      text: `${a.name}'s appraisal${a.filledBy ? `, filled in by ${a.filledBy}` : ""}`,
      link: "Open",
      href: `/hr/appraisals/${a.id}`,
    });
  if (o.noAppraisal.length) {
    const named = o.noAppraisal
      .slice(0, NAMED)
      .map((n) => `${n.name} (${n.last ? `last one ${formatDate(n.last)}` : "none since joining"})`);
    const more = o.noAppraisal.length - NAMED;
    const newest = o.noAppraisal
      .map((n) => n.due)
      .sort()
      .at(-1)!;
    list.push({
      key: `appraisals:${o.institutionId}:${newest}`,
      at: start(newest),
      tag: "Due",
      role: "neutral",
      text: `No appraisal for a year: ${named.join(", ")}${more > 0 ? ` and ${more} more` : ""}`,
      link: "Start",
      href: to("appraisals", { start: "1" }),
    });
  }
  return list;
}
