// The teachers list (T2) and a teacher's profile (T3). A teacher is a person with the Teacher role at the institution,
// whoever employs them: nothing here reads a salary, a document or an ID.
import { and, asc, eq, exists, gte, inArray, isNotNull, isNull, lte, ne, not, sql, type SQL } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { appraisalsOf } from "@/lib/db/hr/appraisals";
import { holidaysOf, leavesOf } from "@/lib/db/hr/leave";
import { classTeacherOf, employedOn, itsPerson, teachesAt } from "@/lib/db/hr/staff";
import { hrYears } from "@/lib/db/hr/years";
import {
  academicYear,
  division,
  grade,
  hrListItem,
  institution,
  staffEmployment,
  staffLeave,
  staffMember,
  userProfile,
} from "@/lib/db/schema";
import { openingYears } from "@/lib/db/years";
import { formatGrade } from "@/lib/format";
import { average, fillerOf, fills } from "@/lib/hr/appraisal";
import { employmentOn, leaveDays, leaveTotals } from "@/lib/hr/days";
import { teacherStatus } from "@/lib/teachers/classes";

/** Employments by person, with what a list may show of each: the job title and the employer. */
async function employments(where: SQL | undefined) {
  const rows = await db()
    .select({
      id: staffEmployment.id,
      staffId: staffEmployment.staffId,
      institutionId: staffEmployment.institutionId,
      employer: institution.name,
      jobTitle: hrListItem.name,
      joinedOn: sql<string>`${staffEmployment.joinedOn}`,
      lastDay: staffEmployment.lastDay,
    })
    .from(staffEmployment)
    .innerJoin(institution, eq(institution.id, staffEmployment.institutionId))
    .leftJoin(hrListItem, eq(hrListItem.id, staffEmployment.jobTitleId))
    .where(and(isNotNull(staffEmployment.joinedOn), where));
  return Map.groupBy(rows, (r) => r.staffId);
}

/** The teachers of an institution by name, or one of them. */
export const onList = (institutionId: string, staffId?: string) =>
  db()
    .select({ id: staffMember.id, name: staffMember.fullName, mobile: staffMember.mobile, email: staffMember.email })
    .from(staffMember)
    .where(and(classTeacherOf(institutionId), staffId ? eq(staffMember.id, staffId) : undefined))
    .orderBy(asc(sql`lower(${staffMember.fullName})`), asc(staffMember.id));

/**
 * The classes these people hold at the institution, this year's and later ones (what Take off the list frees);
 * `now` marks the year its pages open on.
 */
export async function classesOf(institutionId: string, staffIds: string[], day: string) {
  const [opening, rows] = await Promise.all([
    openingYears([institutionId], day),
    db()
      .select({
        staffId: sql<string>`${division.classTeacherId}`,
        yearId: division.academicYearId,
        grade: grade.name,
        name: division.name,
        since: division.classTeacherSince,
        divisionId: division.id,
        from: academicYear.startDate,
        to: academicYear.endDate,
      })
      .from(division)
      .innerJoin(grade, eq(grade.id, division.gradeId))
      .innerJoin(academicYear, eq(academicYear.id, division.academicYearId))
      .where(
        and(
          eq(division.institutionId, institutionId),
          inArray(division.classTeacherId, staffIds),
          isNull(division.removedAt),
          gte(academicYear.endDate, day),
        ),
      )
      .orderBy(asc(academicYear.startDate)),
  ]);
  const now = new Set(opening.map((y) => y.id));
  return rows.map((r) => ({
    staffId: r.staffId,
    label: `${formatGrade(r.grade)} ${r.name}`,
    since: r.since,
    divisionId: r.divisionId,
    from: r.from,
    to: r.to,
    now: now.has(r.yearId),
  }));
}

/** Each person's status on a day, from the leave of that day under any of their employments (DR-39). */
async function statuses(staffIds: string[], day: string) {
  const rows = await db()
    .select({
      staffId: staffEmployment.staffId,
      id: staffLeave.id,
      from: staffLeave.fromDate,
      to: staffLeave.toDate,
      half: staffLeave.halfDay,
      longLeave: staffLeave.longLeave,
    })
    .from(staffLeave)
    .innerJoin(staffEmployment, eq(staffEmployment.id, staffLeave.employmentId))
    .where(
      and(
        inArray(staffEmployment.staffId, staffIds),
        isNull(staffLeave.removedAt),
        lte(staffLeave.fromDate, day),
        gte(staffLeave.toDate, day),
      ),
    );
  const own = Map.groupBy(rows, (r) => r.staffId);
  return new Map(staffIds.map((id) => [id, teacherStatus(own.get(id) ?? [], day)]));
}

/** An employer's school year and holidays: what "Days off this year" counts over (gap 16), as HR's pages do. */
async function employerYear(institutionId: string, day: string) {
  const { now: year } = await hrYears(institutionId, day);
  return { year, holidays: await holidaysOf(institutionId, year) };
}

export async function teacherList(institutionId: string, day: string) {
  const people = await onList(institutionId);
  const ids = people.map((p) => p.id);
  const [own, classes, status] = await Promise.all([
    employments(inArray(staffEmployment.staffId, ids)),
    classesOf(institutionId, ids, day),
    statuses(ids, day),
  ]);
  const current = new Map(ids.map((id) => [id, employmentOn(own.get(id) ?? [], day)]));
  const employers = new Set([...current.values()].flatMap((e) => e?.institutionId ?? []));
  const off = new Map<string, number>();
  for (const employer of employers) {
    const theirs = [...current.values()].flatMap((e) => (e?.institutionId === employer ? e.id : []));
    const { year, holidays } = await employerYear(employer, day);
    const leaves = Map.groupBy(await leavesOf(theirs, year), (l) => l.employmentId);
    for (const id of theirs) off.set(id, leaveTotals(leaves.get(id) ?? [], year, holidays).off);
  }
  return people.map(({ id, name }) => {
    const employment = current.get(id);
    const held = classes.filter((c) => c.staffId === id);
    return {
      id,
      name,
      jobTitle: employment?.jobTitle ?? null,
      status: status.get(id)!,
      classTeacherOf: held.find((c) => c.now)?.label ?? null,
      /** Every class Take off the list would free. */
      frees: held.map((c) => c.label),
      daysOff: employment ? off.get(employment.id)! : null,
    };
  });
}
export type TeacherRow = Awaited<ReturnType<typeof teacherList>>[number];

/**
 * "Add teacher": everybody employed today, at either institution, who is not on this list. Of the other institution's
 * record a name, a job title and the employer, and whether an email has to be asked (gap 14); nothing else.
 */
export async function teacherCandidates(institutionId: string, day: string) {
  const free = await db()
    .select({
      id: staffMember.id,
      name: staffMember.fullName,
      hasLogin: sql<boolean>`(${staffMember.userId} is not null)`,
    }) // prettier-ignore
    .from(staffMember)
    .leftJoin(userProfile, eq(userProfile.userId, staffMember.userId))
    .where(
      and(
        not(exists(teachesAt(institutionId))),
        sql`${userProfile.role} is distinct from 'super_admin'`,
        exists(
          db()
            .select({ one: sql`1` })
            .from(staffEmployment)
            .where(and(itsPerson, isNotNull(staffEmployment.joinedOn), employedOn(day))),
        ),
      ),
    )
    .orderBy(asc(sql`lower(${staffMember.fullName})`), asc(staffMember.id));
  const [own, others] = await Promise.all([
    employments(
      and(
        inArray(
          staffEmployment.staffId,
          free.map((p) => p.id),
        ),
        employedOn(day),
      ),
    ),
    db()
      .select({ name: institution.name })
      .from(institution)
      .where(ne(institution.id, institutionId))
      .orderBy(asc(institution.name)),
  ]);
  return {
    others: others.map((i) => i.name),
    people: free.map((p) => {
      const { jobTitle, employer } = employmentOn(own.get(p.id)!, day)!;
      return { ...p, jobTitle, employer };
    }),
  };
}
export type TeacherCandidate = Awaited<ReturnType<typeof teacherCandidates>>["people"][number];

/** One teacher of the institution (T3); null for anybody who is not on its list. */
export async function teacherProfile(user: AuthUser, institutionId: string, staffId: string, day: string) {
  if (!authorize(user, "teachers.manage", { institutionId }).ok) return null;
  const [person] = await onList(institutionId, staffId);
  if (!person) return null;
  const [own, classes, status] = await Promise.all([
    employments(eq(staffEmployment.staffId, staffId)),
    classesOf(institutionId, [staffId], day),
    statuses([staffId], day),
  ]);
  const employment = employmentOn(own.get(staffId) ?? [], day);
  const [leave, appraisals] = employment
    ? await Promise.all([
        employerYear(employment.institutionId, day).then(async ({ year, holidays }) => {
          const rows = await leavesOf(employment.id, year);
          return {
            from: year.startDate,
            to: year.endDate,
            totals: leaveTotals(rows, year, holidays),
            rows: rows.map(({ from, to, half, decision }) => ({
              from,
              to,
              days: leaveDays({ from, to, half }, holidays),
              decision,
            })),
          };
        }),
        appraisalsOf(employment.id),
      ])
    : [null, []];
  return {
    ...person,
    status: status.get(staffId)!,
    jobTitle: employment?.jobTitle ?? null,
    classes: classes.filter((c) => c.now).map(({ label, since }) => ({ label, since })),
    frees: classes.map((c) => c.label),
    leave,
    // only the ones this institution's coordinator fills in: of somebody who teaches here
    appraisals: appraisals
      .filter(
        (a) =>
          fillerOf(a.held) === "academic_coordinator" &&
          a.held.some((h) => h.role === "teacher" && h.institutionId === institutionId),
      )
      .sort((x, y) => y.from.localeCompare(x.from))
      .map((a) => ({
        id: a.id,
        from: a.from,
        to: a.to,
        average: a.state === "to_fill" ? null : average(a.marks!),
        byYou: a.filledById === user.id,
        filledBy: a.filledBy,
        opens: authorize(user, "hr.read", a).ok || fills(user, a),
      })),
  };
}
