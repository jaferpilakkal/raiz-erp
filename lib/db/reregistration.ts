// Re-registration (stage 5, DR-49), read: each child with a place in an institution's year, what the next year is for
// them, and what the opening needs. `lib/workflows/reregistration.ts` writes it.
import { and, asc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import { visibleInstitutions } from "@/lib/auth/profile";
import type { AuthUser } from "@/lib/authz";
import { formatClass, formatGrade, formatYear } from "@/lib/format";
import { openingYear, yearAfter, yearFollowing } from "@/lib/years";
import { today } from "./applications";
import { db, type Db, type Tx } from "./client";
import { nextGrades } from "./next-grade";
import {
  academicYear,
  division,
  enrolment,
  grade,
  institution,
  reRegistration,
  student,
  tuitionRate,
  userProfile,
} from "./schema";
import { yearsOf, type InstitutionYear } from "./years";

/** A place that has not ended. */
const OPEN = ["approved", "enrolled"] as const;

/** A place for a year after `ended` is approved already. */
const placedAfter = (ended: AnyPgColumn | string) =>
  sql<boolean>`exists (select 1 from enrolment later join academic_year y on y.id = later.academic_year_id
    where later.student_id = ${student.id} and later.status in ('approved', 'enrolled') and y.start_date > ${ended})`;

/** Where a child goes next year; `year` is null while that institution has none that follows. */
export type Next = {
  gradeId: string;
  grade: string;
  institutionId: string;
  institution: string;
  year: InstitutionYear | null;
};

/**
 * An institution's year that re-registration asks from, and the one it asks about: the year its pages open on and the
 * one after it. Either is null while there is none.
 */
export async function reregYears(institutionId: string, day = today(), q: Db | Tx = db()) {
  const own = await yearsOf([institutionId], q);
  const now = openingYear(own, day);
  return { now, next: now && yearAfter(own, now) };
}

/**
 * By grade of the year's institution: where a child who moves up goes (null: "Leaves", undefined: not set in Masters),
 * and one who stays, who is in the same grade of the same institution again.
 */
async function steps(year: InstitutionYear, q: Db | Tx) {
  const [grades, years] = await Promise.all([nextGrades(year.institutionId, q), yearsOf(null, q)]);
  const to = (g: { id: string; name: string; institutionId: string; institution: string }): Next => ({
    gradeId: g.id,
    grade: g.name,
    institutionId: g.institutionId,
    institution: g.institution,
    year: yearFollowing(
      years.filter((y) => y.institutionId === g.institutionId),
      year.endDate,
    ),
  });
  return new Map(
    grades.map((g) => [g.id, { id: g.id, name: g.name, on: g.on, up: g.next && to(g.next), again: to(g) }]),
  );
}

/**
 * Every child with a place in this year (or one of them), by grade, class and name. `next`: where they go, null when
 * they finish, undefined while their grade has no next grade; `placed`: a place for a later year is approved already.
 */
export async function placesOf(year: InstitutionYear, q: Db | Tx = db(), enrolmentId?: string) {
  const [step, rows] = await Promise.all([
    steps(year, q),
    q
      .select({
        enrolmentId: enrolment.id,
        studentId: student.id,
        name: student.fullName,
        admissionNo: student.admissionNo,
        gradeId: enrolment.gradeId,
        grade: grade.name,
        divisionId: enrolment.divisionId,
        division: division.name,
        rowId: reRegistration.id,
        staysAt: reRegistration.staysAt,
        staysBy: userProfile.fullName,
        staysNote: reRegistration.staysNote,
        askedAt: reRegistration.askedAt,
        answer: reRegistration.answer,
        placed: placedAfter(year.endDate),
      })
      .from(enrolment)
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .innerJoin(grade, eq(grade.id, enrolment.gradeId))
      .leftJoin(division, eq(division.id, enrolment.divisionId))
      .leftJoin(reRegistration, eq(reRegistration.enrolmentId, enrolment.id))
      .leftJoin(userProfile, eq(userProfile.userId, reRegistration.staysBy))
      .where(
        and(
          eq(enrolment.academicYearId, year.id),
          inArray(enrolment.status, [...OPEN]),
          enrolmentId ? eq(enrolment.id, enrolmentId) : undefined,
        ),
      )
      .orderBy(asc(grade.sequence), asc(grade.name), asc(division.name), asc(student.fullName), asc(enrolment.id)),
  ]);
  return rows.map((r) => {
    const { up, again } = step.get(r.gradeId)!;
    return { ...r, up, again, next: r.staysAt ? again : up };
  });
}
export type Place = Awaited<ReturnType<typeof placesOf>>[number];

/** Asked whether they come back (gap 1): who moves up or stays, and has no place for a later year yet. */
export const isAsked = (p: Place) => p.next !== null && !p.placed;

/**
 * Why re-registration cannot open yet (gap 2), a sentence each, in the order of the grades: a grade in use, or one a
 * child is asked for, with no next grade, no year to go to or no fees in it.
 */
export async function openingBlocks(year: InstitutionYear, places: Place[], q: Db | Tx = db()) {
  const step = [...(await steps(year, q)).values()];
  const unset = step.filter(
    (g) => g.up === undefined && (g.on || places.some((p) => p.gradeId === g.id && isAsked(p))),
  );
  const to = [...step.filter((g) => g.on).map((g) => g.up), ...places.filter(isAsked).map((p) => p.next)].filter(
    (n): n is Next => !!n,
  );
  const goals = [...new Map(to.map((n) => [n.gradeId, n])).values()];
  const ids = goals.flatMap((n) => n.year?.id ?? []);
  const priced = ids.length
    ? await q
        .select({ gradeId: tuitionRate.gradeId, yearId: tuitionRate.academicYearId })
        .from(tuitionRate)
        .where(inArray(tuitionRate.academicYearId, [...new Set(ids)]))
    : [];
  const why = [
    ...unset.map((g) => `${formatGrade(g.name)} has no next grade yet.`),
    ...goals.flatMap((n) =>
      !n.year
        ? [`${n.institution} has no school year after ${formatYear(year.label)} yet.`]
        : priced.some((t) => t.gradeId === n.gradeId && t.yearId === n.year!.id)
          ? []
          : [`${formatGrade(n.grade)} at ${n.institution} has no fees for ${formatYear(n.year.label)} yet.`],
    ),
  ];
  return [...new Set(why)];
}

/** Y1's window: which years, how many children are asked and from which grades, and who finishes. Null: no next year. */
export async function openingOf(institutionId: string, day = today()) {
  const { now, next } = await reregYears(institutionId, day);
  if (!now || !next) return null;
  const places = await placesOf(now);
  const of = (list: Place[]) => ({
    count: list.length,
    grades: [...new Set(list.map((p) => formatGrade(p.grade)))],
  });
  return { now, next, asked: of(places.filter(isAsked)), finish: of(places.filter((p) => p.next === null)) };
}

export type ShowStays = "all" | "stays";
/** The class picker's value for children who have no class yet. */
export const NO_CLASS = "none";

/**
 * Y2, the coordinator's page: the children of one institution's year, a class at a time or all, with what next year is
 * for each. A pick outside the user's scope falls back to their first institution, so a crafted id shows nothing.
 */
export async function staysScreen(
  user: AuthUser,
  pick: { institutionId?: string; classId?: string; show?: string },
  day = today(),
) {
  const institutions = await visibleInstitutions(user, "rereg.stays");
  const inst = institutions.find((i) => i.id === pick.institutionId) ?? institutions[0] ?? null;
  const { now, next } = inst ? await reregYears(inst.id, day) : { now: null, next: null };
  const places = now && next ? await placesOf(now) : [];
  const classes = [
    ...new Map(
      places.map((p) => [p.divisionId ?? NO_CLASS, p.divisionId ? formatClass(p.grade, p.division) : "No class yet"]),
    ),
  ]
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => Number(a.id === NO_CLASS) - Number(b.id === NO_CLASS));
  const classId = classes.find((c) => c.id === pick.classId)?.id ?? null;
  const show: ShowStays = pick.show === "stays" ? "stays" : "all";
  const rows = places.filter(
    (p) => (!classId || (p.divisionId ?? NO_CLASS) === classId) && (show === "all" || p.staysAt),
  );
  return { institutions, institution: inst, now, next, classes, classId, show, rows };
}

/** The asking institution's own next year, whose window the question belongs to: the form may be for another's (KG 2). */
const asking = alias(academicYear, "asking");

/**
 * The children asked, the eldest first, with the window they are asked in: what the mail and the parent's bell say, and
 * the parent's Home. Only a child whose place this year still stands.
 */
export const askedChildren = (where: SQL, q: Db | Tx = db()) =>
  q
    .select({
      id: reRegistration.id,
      enrolmentId: enrolment.id,
      studentId: student.id,
      familyId: student.familyId,
      name: student.fullName,
      institution: institution.name,
      phone: institution.phone,
      askedAt: reRegistration.askedAt,
      answer: reRegistration.answer,
      closes: asking.reregCloses,
      startDate: asking.startDate,
      endDate: asking.endDate,
      placed: placedAfter(academicYear.endDate),
    })
    .from(reRegistration)
    .innerJoin(enrolment, eq(enrolment.id, reRegistration.enrolmentId))
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(
      asking,
      and(
        eq(asking.institutionId, enrolment.institutionId),
        isNotNull(asking.reregCloses),
        sql`${asking.startDate} = (select min(n.start_date) from academic_year n
          where n.institution_id = ${enrolment.institutionId} and n.start_date > ${academicYear.endDate})`,
      ),
    )
    .where(and(isNotNull(reRegistration.askedAt), inArray(enrolment.status, [...OPEN]), where))
    .orderBy(asc(student.dob), asc(student.fullName), asc(reRegistration.id));
