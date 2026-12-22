// The teachers' leave (T4): the same rows HR sees on H6, of everyone on this institution's teachers list, wherever
// each was entered. Nothing here reads a salary or why a leave is paid.
import { and, asc, desc, eq, gte, isNull, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { holidaysOf } from "@/lib/db/hr/leave";
import { classTeacherOf, itsPerson } from "@/lib/db/hr/staff";
import { staffEmployment, staffLeave, staffMember } from "@/lib/db/schema";
import { leaveDays } from "@/lib/hr/days";
import { classesOf, onList } from "./list";

/** From the first of this month, and whatever is still to verify (gap 8); the newest first. */
export async function teacherLeaves(institutionId: string, day: string) {
  const rows = await db()
    .select({
      id: staffLeave.id,
      employer: staffEmployment.institutionId,
      name: staffMember.fullName,
      from: staffLeave.fromDate,
      to: staffLeave.toDate,
      half: staffLeave.halfDay,
      long: staffLeave.longLeave,
      decision: staffLeave.decision,
    })
    .from(staffLeave)
    .innerJoin(staffEmployment, eq(staffEmployment.id, staffLeave.employmentId))
    .innerJoin(staffMember, itsPerson)
    .where(
      and(
        classTeacherOf(institutionId),
        isNull(staffLeave.removedAt),
        or(gte(staffLeave.toDate, `${day.slice(0, 7)}-01`), isNull(staffLeave.decision)),
      ),
    )
    .orderBy(desc(staffLeave.fromDate), asc(sql`lower(${staffMember.fullName})`), asc(staffLeave.id));
  const holidays = new Map(
    await Promise.all([...new Set(rows.map((r) => r.employer))].map(async (i) => [i, await holidaysOf(i)] as const)),
  );
  return rows.map(({ employer, ...l }) => ({ ...l, days: leaveDays(l, holidays.get(employer)!) }));
}
export type TeacherLeaveRow = Awaited<ReturnType<typeof teacherLeaves>>[number];

/** "Add leave": the teachers list, each with the classes they are class teacher of, this year's and later ones. */
export async function teacherChoices(institutionId: string, day: string) {
  const people = await onList(institutionId);
  const classes = await classesOf(
    institutionId,
    people.map((p) => p.id),
    day,
  );
  return people.map(({ id, name }) => ({
    id,
    name,
    classes: classes.filter((c) => c.staffId === id).map(({ label, from, to }) => ({ label, from, to })),
  }));
}
export type TeacherChoice = Awaited<ReturnType<typeof teacherChoices>>[number];
