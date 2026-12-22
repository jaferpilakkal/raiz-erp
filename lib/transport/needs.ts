// What waits for the transport coordinator (R1, remaining-portals §1.6): the dashboard's "Needs action" and the bell's
// items. A line is there while its cause is, read or not. Pure: no I/O.
import { formatDate, formatYear } from "@/lib/format";
import { bitsOf, type FeeYear } from "@/lib/fees/terms";
import { daysAfter } from "@/lib/hr/days";
import { monthWords } from "./months";
import type { RequestKind } from "./request";

/** `at` is when it came up, so the bell knows what is new to whom. */
export type TransportNeed = { key: string; at: Date; title: string; note: string | null; href: string };

export type Waiting = {
  id: string;
  name: string;
  kind: RequestKind;
  months: number;
  areaName: string | null;
  year: FeeYear;
  askedAt: Date;
};
/** A child's year that the office's new address, or a change to the year before, left to look at (gaps 7 and 9). */
export type Mark = {
  enrolmentId: string;
  name: string;
  check: "address" | "next_year";
  on: string;
  villa: string | null;
  yearLabel: string;
  /** The year has not begun on the day of reading. */
  coming: boolean;
};
export type TransportOpen = {
  institutionId: string;
  waiting: Waiting[];
  /** Who is "Not assigned" on the Students page, with when their form was approved. */
  unassigned: { approvedAt: Date | null }[];
  marks: Mark[];
};

const dayOf = (at: Date) => at.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });
const startOfDay = (day: string) => new Date(`${day}T00:00:00+04:00`);

function asks(r: Waiting) {
  if (r.kind === "skip") return `Asks to skip ${monthWords(r.months, r.year)}`;
  const first = monthWords(1 << bitsOf(r.months)[0]!, r.year);
  return r.kind === "start" ? `Asks to start in ${first}, from ${r.areaName}` : `Asks to stop from ${first}`;
}

/** The week before the one `today` is in, Monday to Sunday. */
function lastWeek(today: string) {
  const monday = daysAfter(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  return { from: daysAfter(monday, -7), to: daysAfter(monday, -1) };
}

export function transportNeeds(o: TransportOpen, today: string): TransportNeed[] {
  const to = (path: string, more: Record<string, string> = {}) =>
    `/transport/${path}?${new URLSearchParams({ institution: o.institutionId, ...more })}`;
  const list: TransportNeed[] = o.waiting.map((r) => ({
    key: `transport-request:${r.id}`,
    at: r.askedAt,
    title: r.name,
    note: asks(r),
    href: to("requests"),
  }));

  const n = o.unassigned.length;
  if (n) {
    const week = lastWeek(today);
    const approved = o.unassigned.flatMap((c) => c.approvedAt ?? []);
    const fresh = approved.map(dayOf).filter((d) => d >= week.from && d <= week.to).length;
    list.push({
      key: `unassigned:${o.institutionId}`,
      // new again when another child's form is approved
      at: new Date(Math.max(0, ...approved.map((d) => d.getTime()))),
      title: `${n} ${n === 1 ? "student" : "students"} not assigned`,
      note: fresh ? `${fresh === 1 ? "One was" : `${fresh} were`} approved last week` : null,
      href: to("students", { tab: "unassigned" }),
    });
  }

  for (const check of ["address", "next_year"] as const)
    for (const m of o.marks.filter((x) => x.check === check)) {
      const year = formatYear(m.yearLabel);
      const saved = `Saved by the office on ${formatDate(m.on)}. Set the new area`;
      list.push({
        key: `${check}:${m.enrolmentId}:${m.on}`,
        at: startOfDay(m.on),
        ...(check === "address"
          ? {
              title: `${m.name} has a new address`,
              note: [m.coming ? year : null, m.villa, saved].filter(Boolean).join(". "),
            }
          : { title: `Check next year's transport for ${m.name}`, note: year }),
        href: to(`students/${m.enrolmentId}`),
      });
    }
  return list;
}
