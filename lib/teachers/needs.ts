// What waits for the academic coordinator (T1): the dashboard's "Needs action" and the bell's items. A line is there
// while its cause is, read or not. Pure: no I/O.
import type { AuthUser } from "@/lib/authz";
import { formatDate } from "@/lib/format";
import type { Need } from "@/lib/hr/needs";
import { asked, type Held } from "@/lib/hr/appraisal";
import type { ClassOn } from "./classes";

/** The start of a day in the UAE, which has no summer time. */
export const startOfDay = (day: string) => new Date(`${day}T00:00:00+04:00`);
export const later = (...at: Date[]) => new Date(Math.max(...at.map((d) => d.getTime())));

/** The order the lines stand in (T1). */
export const NEED_TAGS = ["To answer", "To fill in", "No teacher", "To name"];

export type ClassNeed = {
  divisionId: string;
  gradeId: string;
  label: string;
  /** Missing for a removed class. */
  on: ClassOn | undefined;
  /** When whatever gave the class to the coordinator, or left it without a teacher, came up. */
  since: Date;
  /** The leave requests waiting for an answer, and when the newest was asked. */
  waiting: number;
  askedAt: Date | null;
};

export function teacherNeeds(institutionId: string, classes: ClassNeed[], toName: ToName[]): Need[] {
  const lines = (tag: string, of: (c: ClassNeed) => Omit<Need, "tag" | "role"> | null): Need[] =>
    classes.flatMap((c) => {
      const line = c.on?.open ? of(c) : null;
      return line ? [{ ...line, tag, role: tag === "No teacher" ? "neutral" : "warning" }] : [];
    });
  return [
    ...lines("To answer", (c) => {
      if (!c.on!.coordinator || !c.waiting) return null;
      const what = c.waiting === 1 ? "Leave request" : `${c.waiting} leave requests`;
      const why = c.on!.teacher || c.on!.needsActing ? "whose teacher is away today" : "which has no class teacher";
      return {
        key: `answer:${c.divisionId}`,
        at: later(c.since, c.askedAt!),
        text: `${what} for ${c.label}, ${why}`,
        link: "Open",
        href: "/leave-requests",
      };
    }),
    ...lines("No teacher", (c) =>
      c.on!.teacher || c.on!.needsActing
        ? null
        : {
            key: `noteacher:${c.divisionId}`,
            at: c.since,
            text: `${c.label} has no class teacher`,
            link: "Choose",
            href: `/divisions?${new URLSearchParams({ institution: institutionId, grade: c.gradeId, division: c.divisionId })}#division`,
          },
    ),
    ...toName.map((t) => ({
      key: `name:${t.leaveId}:${t.divisionId}`,
      at: t.since,
      tag: "To name",
      role: "warning" as const,
      text: `Name an acting teacher for ${t.label}: ${t.name} is on long leave ${formatDate(t.from)} to ${formatDate(t.to)}`,
      link: "Name",
      href: nameHref(t),
    })),
  ];
}

/** A class whose teacher has a long leave, under way or to come, that nobody acts for (T4, gap 6). */
export type ToName = {
  divisionId: string;
  institutionId: string;
  leaveId: string;
  staffId: string;
  name: string;
  label: string;
  from: string;
  to: string;
  /** When it came up: the leave was entered, or the acting place for it ended. */
  since: Date;
};

/** Academics' dashboard with the "Name an acting teacher" window open: for one leave of one class. */
export const nameHref = (t: Pick<ToName, "leaveId" | "divisionId">) =>
  `/dashboard/academics?${new URLSearchParams({ leave: t.leaveId, acting: t.divisionId })}`;

type Asked = { id: string; name: string; note: string | null; movedAt: Date; institutionId: string; held: Held };

/**
 * The appraisals this user fills in. With an institution chosen, a teacher's counts where they hold the Teacher role,
 * anybody else's where they are employed.
 */
export const appraisalNeeds = (user: AuthUser, rows: Asked[], institutionId?: string): Need[] =>
  rows
    .filter((a) => asked(user, a))
    .filter((a) => {
      if (!institutionId) return true;
      const teaches = a.held.filter((h) => h.role === "teacher").map((h) => h.institutionId);
      return teaches.length ? teaches.includes(institutionId) : a.institutionId === institutionId;
    })
    .map((a) => ({
      key: `fill:${a.id}`,
      at: a.movedAt,
      tag: "To fill in",
      role: "warning" as const,
      text: a.note ? `Appraisal of ${a.name} came back to you` : `Appraisal of ${a.name}, started by HR`,
      link: "Open",
      href: `/hr/appraisals/${a.id}`,
    }));
