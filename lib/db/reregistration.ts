// Re-registration (stage 5, DR-49), read: each child with a place in an institution's year, what the next year is for
// them, and what the opening needs. `lib/workflows/reregistration.ts` writes it.
import { and, asc, desc, eq, getTableColumns, gt, inArray, isNotNull, ne, or, sql, type SQL } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import { questionState, reregTable, withSibling, type ReregValues } from "@/lib/applications/rereg";
import { matchesStudent } from "@/lib/applications/find";
import { STATUS_LABEL } from "@/lib/applications/labels";
import { saysNothing } from "@/lib/applications/to-student";
import { visibleInstitutions } from "@/lib/auth/profile";
import { institutionsFor, type AuthUser } from "@/lib/authz";
import type { ListExport } from "@/lib/export";
import { andList } from "@/lib/families/labels";
import { formatClass, formatDate, formatGrade, formatPhone, formatYear } from "@/lib/format";
import { phoneDigits } from "@/lib/validators/application";
import { lastLeft, openingYear, yearAfter, yearFollowing } from "@/lib/years";
import { today } from "./applications";
import { db, type Db, type Tx } from "./client";
import { latestDocument } from "./documents";
import { loadPlan } from "./fee-plan";
import { nextGrades } from "./next-grade";
import {
  academicYear,
  application,
  area,
  discount,
  division,
  enrolment,
  family,
  grade,
  guardian,
  institution,
  program,
  reRegistration,
  student,
  transportRate,
  tuitionRate,
  userProfile,
} from "./schema";
import { formYears, openingYears, yearsOf, type InstitutionYear } from "./years";

const formGrade = alias(grade, "form_grade");

/** A place that has not ended. */
const OPEN = ["approved", "enrolled"] as const;

/** A place for a year after `ended` is approved already. */
const placedAfter = (ended: AnyPgColumn | string) =>
  sql<boolean>`exists (select 1 from enrolment later join academic_year y on y.id = later.academic_year_id
    where later.student_id = ${student.id} and later.status in ('approved', 'enrolled') and y.start_date > ${ended})`;

/**
 * A child whose year the night has completed, with no place after it and nobody to say yet what happens now (Y9, gap 15).
 * The query joins the student. One who left has a reason on the year.
 */
export const waiting = sql<boolean>`(${enrolment}.status = 'completed' and ${enrolment}.status_reason is null
  and ${student}.status = 'active'
  and exists (select 1 from academic_year c where c.id = ${enrolment}.academic_year_id and c.closed_at is not null)
  and not exists (select 1 from enrolment o join academic_year y on y.id = o.academic_year_id
    where o.student_id = ${enrolment}.student_id and (o.status in ('approved', 'enrolled') or (o.status = 'completed'
      and y.start_date > (select c.start_date from academic_year c where c.id = ${enrolment}.academic_year_id)))))`;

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
 * and one who stays, who is in the same grade of the same institution again. `day`: to no year that is over by then.
 */
async function steps(year: InstitutionYear, q: Db | Tx, day?: string) {
  const [grades, years] = await Promise.all([nextGrades(year.institutionId, q), yearsOf(null, q)]);
  const to = (g: { id: string; name: string; institutionId: string; institution: string }): Next => ({
    gradeId: g.id,
    grade: g.name,
    institutionId: g.institutionId,
    institution: g.institution,
    year: yearFollowing(
      years.filter((y) => y.institutionId === g.institutionId && (!day || y.endDate >= day)),
      year.endDate,
    ),
  });
  return new Map(
    grades.map((g) => [g.id, { id: g.id, name: g.name, on: g.on, up: g.next && to(g.next), again: to(g) }]),
  );
}

/** The places of a year completed by hand or by the night, of children who have not left. */
export const completed = and(eq(enrolment.status, "completed"), eq(student.status, "active"));

/**
 * Every child with a place in this year (or one of them), by grade, class and name. `next`: where they go, null when
 * they finish, undefined while their grade has no next grade; `placed`: a place for a later year is approved already.
 * `also`: places that are over and count here too. `goal`: a child who left comes back to this (Y10), whatever their
 * grade's next one is; what was answered for that year is theirs, not what they answered when they left. `day`: a child
 * who waits goes to the year of that day, or a later one.
 */
export async function placesOf(
  year: InstitutionYear,
  q: Db | Tx = db(),
  enrolmentId?: string,
  { also, goal, day }: { also?: SQL; goal?: Next; day?: string } = {},
) {
  const [step, rows] = await Promise.all([
    steps(year, q, day),
    q
      .select({
        enrolmentId: enrolment.id,
        studentId: student.id,
        familyId: student.familyId,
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
        remindedAt: reRegistration.remindedAt,
        reminderQueuedAt: reRegistration.reminderQueuedAt,
        answer: reRegistration.answer,
        reason: reRegistration.reason,
        saidSo: reRegistration.saidSo,
        applicationId: reRegistration.applicationId,
        formStatus: application.status,
        formInstitutionId: application.institutionId,
        formYearId: application.academicYearId,
        formGradeId: application.gradeId,
        formGrade: formGrade.name,
        placed: placedAfter(year.endDate),
      })
      .from(enrolment)
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .innerJoin(grade, eq(grade.id, enrolment.gradeId))
      .leftJoin(division, eq(division.id, enrolment.divisionId))
      .leftJoin(
        reRegistration,
        and(eq(reRegistration.enrolmentId, enrolment.id), goal && eq(reRegistration.academicYearId, goal.year!.id)),
      )
      .leftJoin(userProfile, eq(userProfile.userId, reRegistration.staysBy))
      .leftJoin(application, eq(application.id, reRegistration.applicationId))
      .leftJoin(formGrade, eq(formGrade.id, application.gradeId))
      .where(
        and(
          eq(enrolment.academicYearId, year.id),
          or(inArray(enrolment.status, [...OPEN]), also),
          enrolmentId ? eq(enrolment.id, enrolmentId) : undefined,
        ),
      )
      .orderBy(asc(grade.sequence), asc(grade.name), asc(division.name), asc(student.fullName), asc(enrolment.id)),
  ]);
  return rows.map((r) => {
    const { up, again } = step.get(r.gradeId)!;
    return { ...r, up, again, next: goal ?? (r.staysAt ? again : up) };
  });
}
export type Place = Awaited<ReturnType<typeof placesOf>>[number];

/** Asked whether they come back (gap 1): who moves up or stays, and has no place for a later year yet. */
export const isAsked = (p: Place) => p.next !== null && !p.placed;

/**
 * Why re-registration cannot open yet (gap 2), a sentence each, in the order of the grades: a grade in use, or one a
 * child is asked for, with no next grade, no year to go to, one that begins before this one has ended (a child is at
 * one school at a time) or no fees in it.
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
        : n.year.startDate <= year.endDate
          ? [
              `${formatYear(n.year.label)} at ${n.institution} begins on ${formatDate(n.year.startDate)}, before this school year ends on ${formatDate(year.endDate)}.`,
            ]
          : priced.some((t) => t.gradeId === n.gradeId && t.yearId === n.year!.id)
            ? []
            : [`${formatGrade(n.grade)} at ${n.institution} has no fees for ${formatYear(n.year.label)} yet.`],
    ),
  ];
  return [...new Set(why)];
}

/**
 * Y1's window: which years, how many children are asked and from which grades, who finishes, and the grades whose next
 * one is at another institution, where its fees are. Null: no next year.
 */
export async function openingOf(institutionId: string, day = today()) {
  const { now, next } = await reregYears(institutionId, day);
  if (!now || !next) return null;
  const [places, grades] = await Promise.all([placesOf(now), steps(now, db())]);
  const of = (list: Place[]) => ({
    count: list.length,
    grades: [...new Set(list.map((p) => formatGrade(p.grade)))],
  });
  const elsewhere = [...grades.values()].flatMap((g) =>
    g.on && g.up && g.up.institutionId !== institutionId
      ? [{ grade: formatGrade(g.name), next: `${formatGrade(g.up.grade)} at ${g.up.institution}` }]
      : [],
  );
  return { now, next, asked: of(places.filter(isAsked)), finish: of(places.filter((p) => p.next === null)), elsewhere };
}

export type ShowStays = "all" | "stays";
/** The class picker's value for children who have no class yet. */
export const NO_CLASS = "none";
const classOf = (p: Place) => p.divisionId ?? NO_CLASS;
/** The class picker of a list of children: each class once, those without one last. */
const classesOf = (places: Place[]) =>
  [...new Map(places.map((p) => [classOf(p), p.divisionId ? formatClass(p.grade, p.division) : "No class yet"]))]
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => Number(a.id === NO_CLASS) - Number(b.id === NO_CLASS));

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
  const classes = classesOf(places);
  const classId = classes.find((c) => c.id === pick.classId)?.id ?? null;
  const show: ShowStays = pick.show === "stays" ? "stays" : "all";
  const rows = places.filter((p) => (!classId || classOf(p) === classId) && (show === "all" || p.staysAt));
  return { institutions, institution: inst, now, next, classes, classId, show, rows };
}

/** Y5's three tabs, in their order. */
export const ANSWER_TABS = {
  not_answered: "Not answered",
  re_registered: "Re-registered",
  not_coming_back: "Not coming back",
} as const;
export type AnswerTab = keyof typeof ANSWER_TABS;

/** Where each child of the year stands (Y5): by answer, and those who finish and are asked nothing. */
export function answersOf(places: Place[]) {
  const out: Record<AnswerTab | "finish", Place[]> = {
    not_answered: [],
    re_registered: [],
    not_coming_back: [],
    finish: [],
  };
  for (const p of places)
    out[
      p.placed || p.answer === "re_register"
        ? "re_registered"
        : p.answer === "not_coming_back"
          ? "not_coming_back"
          : p.next === null
            ? "finish"
            : "not_answered"
    ].push(p);
  return out;
}

/** What became of a sent answer: its form's status, until the place is there. */
export const answerStatus = (p: Place) => (p.placed ? "approved" : (p.formStatus ?? "submitted"));

/** Whether the office can answer for the parent (Y5), as `toAnswer` decides: until next year's place is approved. */
export const canAnswer = (p: Place) => !p.placed && !!p.next?.year;

export type AnswersPick = { institutionId?: string; tab?: AnswerTab; classId?: string; q?: string };

/** Who the office calls: the parent the family is addressed as, with their mobile, else the other parent's. */
export async function contactsOf(places: Place[]) {
  const ids = [...new Set(places.map((p) => p.familyId))];
  const rows = ids.length ? await db().select().from(guardian).where(inArray(guardian.familyId, ids)) : [];
  const families = Map.groupBy(rows, (g) => g.familyId);
  return new Map(
    ids.map((id) => {
      const parents = (["father", "mother"] as const).flatMap(
        (is) => families.get(id)?.filter((g) => g.relation === is) ?? [],
      );
      return [
        id,
        {
          name: parents[0]?.fullName ?? null,
          mobile: parents.find((g) => g.mobile)?.mobile ?? null,
          mobiles: parents.flatMap((g) => g.mobile ?? []),
        },
      ];
    }),
  );
}

/**
 * Y5, the office's page: who of an institution's year has answered. Raiz Global's list has KG 2 though their form goes
 * to the other institution. A pick outside the user's scope falls back to their first institution. `window`: the next
 * year whose re-registration it is; before its first day there is nothing to list.
 */
export async function answersScreen(user: AuthUser, pick: AnswersPick, day = today()) {
  const institutions = await visibleInstitutions(user, "rereg.manage");
  const inst = institutions.find((i) => i.id === pick.institutionId) ?? institutions[0] ?? null;
  const { now, next: window } = inst ? await reregYears(inst.id, day) : { now: null, next: null };
  const places = now && window?.reregOpenedAt ? await placesOf(now) : [];
  const { finish, ...lists } = answersOf(places);
  const tab: AnswerTab = pick.tab ?? "not_answered";
  const classes = classesOf(lists[tab]);
  const classId = classes.find((c) => c.id === pick.classId)?.id ?? null;
  const contacts = await contactsOf(lists[tab]);
  const q = pick.q?.trim() ?? "";
  // a number as it is typed, with or without its code and spaces
  const digits = phoneDigits(q).replace(/^971/, "");
  const rows = lists[tab]
    .map((p) => ({ ...p, parent: contacts.get(p.familyId)! }))
    .filter(
      (p) =>
        (!classId || classOf(p) === classId) &&
        (matchesStudent(q, p) || (/^\d{4,}$/.test(digits) && p.parent.mobiles.some((m) => m.includes(digits)))),
    );
  return {
    institutions,
    institution: inst,
    now,
    window,
    /** Parents can still answer, so a reminder has a purpose. */
    open: !!window?.reregOpenedAt && window.reregCloses! >= day,
    counts: {
      not_answered: lists.not_answered.length,
      re_registered: lists.re_registered.length,
      not_coming_back: lists.not_coming_back.length,
    },
    finish: { count: finish.length, grades: andList([...new Set(finish.map((p) => formatGrade(p.grade)))]) },
    tab,
    classes,
    classId,
    q,
    rows,
  };
}
export type AnswersScreen = Awaited<ReturnType<typeof answersScreen>>;
export type AnswerRow = AnswersScreen["rows"][number];

/** Y5's Export: the open tab as the screen shows it. Null while there is no list. */
export async function answersExport(user: AuthUser, pick: AnswersPick, day = today()): Promise<ListExport | null> {
  const s = await answersScreen(user, pick, day);
  if (!s.institution || !s.window?.reregOpenedAt) return null;
  const last = {
    not_answered: { header: "Last reminder", cell: (r: AnswerRow) => r.remindedAt && formatDate(today(r.remindedAt)) },
    re_registered: { header: "Form", cell: (r: AnswerRow) => STATUS_LABEL[answerStatus(r)] },
    not_coming_back: { header: "Reason", cell: (r: AnswerRow) => r.reason },
  }[s.tab];
  return {
    title: `Re-registration, ${ANSWER_TABS[s.tab].toLowerCase()}`,
    filters: [
      formatYear(s.window.label),
      s.institution.name,
      s.classId && s.classes.find((c) => c.id === s.classId)!.label,
      s.q && `Search: ${s.q}`,
    ].filter((x): x is string => !!x),
    columns: ["Adm. no.", "Student", "Class", "Next year", "Parent", "Mobile", last.header],
    rows: s.rows.map((r) => [
      r.admissionNo,
      r.name,
      formatClass(r.grade, r.division),
      r.next ? nextLabel(r) : null,
      r.parent.name,
      r.parent.mobile && formatPhone(r.parent.mobile),
      last.cell(r),
    ]),
  };
}

/**
 * The number beside Admission's Re-registration (Y5): the children the office's lists show as not answered, counted
 * without reading the lists, since every page asks.
 */
export async function pendingAnswers(user: AuthUser, day = today()) {
  const ids = institutionsFor(user, "rereg.manage");
  if (ids?.length === 0) return 0;
  const now = await openingYears(ids, day);
  if (!now.length) return 0;
  const [r] = await db().execute<{ n: number }>(sql`
    select count(*)::int as n from enrolment e
    join academic_year y on y.id = e.academic_year_id
    join lateral (select n.rereg_opened_at from academic_year n
      where n.institution_id = y.institution_id and n.start_date > y.end_date order by n.start_date limit 1) w
      on w.rereg_opened_at is not null
    left join re_registration r on r.enrolment_id = e.id
    left join next_grade g on g.grade_id = e.grade_id
    where e.academic_year_id in (${sql.join(
      now.map((y) => sql`${y.id}::uuid`),
      sql`, `,
    )})
      and e.status in ('approved', 'enrolled') and r.answer is null
      and (r.stays_at is not null or g.grade_id is null or g.next_grade_id is not null)
      and not exists (select 1 from enrolment later join academic_year l on l.id = later.academic_year_id
        where later.student_id = e.student_id and later.status in ('approved', 'enrolled') and l.start_date > y.end_date)`);
  return r!.n;
}

/** The asking institution's own next year, whose window the question belongs to: the form may be for another's (KG 2). */
const asking = alias(academicYear, "asking");

/**
 * The children asked, the eldest first, with the window they are asked in: what the mail and the parent's bell say, and
 * the parent's Home. Only a child whose place this year still stands, or who waits after its night.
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
      remindedAt: reRegistration.remindedAt,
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
    .where(and(isNotNull(reRegistration.askedAt), or(inArray(enrolment.status, [...OPEN]), waiting), where))
    .orderBy(asc(student.dob), asc(student.fullName), asc(reRegistration.id));

/** The form an answer made, while the school has not decided it. */
export const waitingForm = (p: Pick<Place, "applicationId" | "formStatus">) =>
  p.formStatus === "submitted" || p.formStatus === "needs_info" ? p.applicationId : null;

/**
 * Whether the coordinator can set or take off the mark (Y2), by `setStays`'s own rules: until next year's place is
 * approved, and once the parent has re-registered while that form waits, which goes to the other grade with it.
 */
export const canMark = (p: Place) =>
  !p.placed && p.next !== undefined && (!p.answer || (waitingForm(p) !== null && !!(p.staysAt ? p.up : p.again)?.year));

/**
 * Whether the form that waits is for the institution and the year the child goes to now: a grade corrected, or a next
 * grade changed in Masters, after the answer may send them elsewhere.
 */
const formFits = (p: Place) =>
  waitingForm(p) !== null && p.formInstitutionId === p.next?.institutionId && p.formYearId === p.next?.year?.id;

/** "Grade 3", or "Grade 2 again"; for a form that waits its own grade, which the office may have corrected. */
export const nextLabel = (p: Place) =>
  formFits(p) && p.formGradeId !== p.next!.gradeId
    ? formatGrade(p.formGrade!)
    : `${formatGrade(p.next!.grade)}${p.staysAt ? " again" : ""}`;

/** A grade and a year a child who left may come back to, as the page's picker sends it: "<grade>.<year>". */
export type Comeback = Next & { year: InstitutionYear; key: string };

/**
 * Where a child who left may come back to (Y10): every grade in use with fees, in a year open to the form or that the
 * office may still enter by hand, at either institution.
 */
export async function comebacks(day = today(), q: Db | Tx = db()): Promise<Comeback[]> {
  const years = (await formYears(null, true, day, q)).filter((y) => y.endDate >= day);
  if (!years.length) return [];
  const rows = await q
    .select({
      gradeId: grade.id,
      grade: grade.name,
      institutionId: institution.id,
      institution: institution.name,
      yearId: tuitionRate.academicYearId,
    })
    .from(tuitionRate)
    .innerJoin(grade, eq(grade.id, tuitionRate.gradeId))
    .innerJoin(program, eq(program.id, grade.programId))
    .innerJoin(institution, eq(institution.id, grade.institutionId))
    .where(
      and(
        inArray(
          tuitionRate.academicYearId,
          years.map((y) => y.id),
        ),
        eq(grade.isActive, true),
        eq(program.isActive, true),
        eq(institution.isActive, true),
      ),
    )
    .orderBy(asc(institution.name), asc(grade.sequence), asc(grade.name));
  return years.flatMap((year) =>
    rows.filter((r) => r.yearId === year.id).map((r) => ({ ...r, year, key: `${r.gradeId}.${year.id}` })),
  );
}

/** The place a child who has left was last at school in, once its year is over (Y10): coming back in it is Change status. */
async function leftPlace(enrolmentId: string, day: string, q: Db | Tx) {
  const places = await q
    .select({
      id: enrolment.id,
      startDate: academicYear.startDate,
      endDate: academicYear.endDate,
      endedOn: enrolment.statusEffectiveDate,
      status: enrolment.status,
    })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .where(
      and(
        ne(student.status, "active"),
        sql`${enrolment.studentId} = (select o.student_id from enrolment o where o.id = ${enrolmentId}::uuid)`,
      ),
    )
    .orderBy(desc(academicYear.startDate));
  if (!places.length || places.some((p) => p.status === "approved" || p.status === "enrolled")) return false;
  const last = lastLeft(places);
  return last.id === enrolmentId && last.endDate < day;
}
/** Whether the office may re-register this child from this page (Y10). */
export const canComeBack = (enrolmentId: string, day = today()) => leftPlace(enrolmentId, day, db());

/**
 * What the office's page needs before a grade and a year are chosen (Y9, Y10): the child, whether they wait, and the
 * grade and year of a form of theirs that waits, as the picker keys it.
 */
export async function officeChild(enrolmentId: string) {
  const [c] = await db()
    .select({
      name: student.fullName,
      waits: waiting,
      gradeId: application.gradeId,
      yearId: application.academicYearId,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .leftJoin(reRegistration, eq(reRegistration.enrolmentId, enrolment.id))
    .leftJoin(
      application,
      and(eq(application.id, reRegistration.applicationId), inArray(application.status, ["submitted", "needs_info"])),
    )
    .where(eq(enrolment.id, enrolmentId))
    .orderBy(sql`${application.id} is null`)
    .limit(1);
  return c && { name: c.name, waits: c.waits, sent: c.gradeId ? `${c.gradeId}.${c.yearId}` : null };
}

/**
 * One child's place with what next year is for them, and the window they are asked in: their place of this year, or the
 * year that is over of a child who waits (`waits`; their institution may have no next year). With `to`, of a child who
 * has left and comes back (`left`), to that grade and year. Null without one.
 */
export async function placeNow(enrolmentId: string, day = today(), q: Db | Tx = db(), to?: string) {
  const [e] = await q
    .select({ institutionId: enrolment.institutionId, yearId: enrolment.academicYearId, waiting })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .where(eq(enrolment.id, enrolmentId));
  if (!e) return null;
  const goal = to === undefined ? undefined : (await comebacks(day, q)).find((g) => g.key === to);
  const left = to !== undefined;
  if (left && (!goal || !(await leftPlace(enrolmentId, day, q)))) return null;
  const own = await yearsOf([e.institutionId], q);
  const over = left || e.waiting;
  const now = over ? own.find((y) => y.id === e.yearId)! : openingYear(own, day);
  const window = now && yearAfter(own, now);
  if (!now || (!window && !over)) return null;
  const which = left ? { also: ne(student.status, "active"), goal } : e.waiting ? { also: completed, day } : {};
  const [place] = await placesOf(now, q, enrolmentId, which);
  return place ? { now, window, place, waits: e.waiting, left, which } : null;
}
export type PlaceNow = NonNullable<Awaited<ReturnType<typeof placeNow>>>;

/** The child's place after this year, once it is approved: where they go, and the letter that says so. */
async function placeAfter(studentId: string, ended: string) {
  const [e] = await db()
    .select({ id: enrolment.id, grade: grade.name })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .where(
      and(eq(enrolment.studentId, studentId), inArray(enrolment.status, [...OPEN]), gt(academicYear.startDate, ended)),
    )
    .orderBy(asc(academicYear.startDate))
    .limit(1);
  return e && { grade: e.grade, letterId: (await latestDocument(db(), e.id, "admission_letter"))?.id ?? null };
}

/**
 * The question on a family's Home (Y3): each child asked, the eldest first, and where their answer stands on `day`. After
 * the year's end also a child who waits and was never asked: their parent is told to call the school.
 */
export async function familyQuestions(familyId: string, day = today()) {
  const mine = eq(student.familyId, familyId);
  const [asked, waits] = await Promise.all([
    askedChildren(mine),
    db()
      .select({ enrolmentId: enrolment.id, institution: institution.name, phone: institution.phone })
      .from(enrolment)
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .innerJoin(institution, eq(institution.id, enrolment.institutionId))
      .where(and(mine, waiting))
      .orderBy(asc(student.dob), asc(student.fullName)),
  ]);
  const unasked = waits
    .filter((w) => !asked.some((a) => a.enrolmentId === w.enrolmentId))
    .map((w) => ({ ...w, closes: null }));
  const found = await Promise.all(
    [...asked, ...unasked].map(async (c) => {
      const at = await placeNow(c.enrolmentId, day);
      // another year has begun, or a mark taken off since lets them finish
      if (!at || (!at.waits && !at.place.next && !at.place.placed)) return [];
      const { place: p, now } = at;
      const closes = c.closes ?? now.endDate;
      const later = p.placed ? await placeAfter(p.studentId, now.endDate) : undefined;
      return [
        {
          enrolmentId: p.enrolmentId,
          name: p.name,
          institution: c.institution,
          phone: c.phone,
          now: formatClass(p.grade, p.division),
          /** Null for one who waits while their grade has no next one. */
          next: later ? formatGrade(later.grade) : p.next ? nextLabel(p) : null,
          letterId: later?.letterId ?? null,
          closes,
          endDate: now.endDate,
          ...questionState({ answer: p.answer, formStatus: p.formStatus, placed: p.placed, closes }, day),
        },
      ];
    }),
  );
  return found.flat();
}
export type FamilyQuestion = Awaited<ReturnType<typeof familyQuestions>>[number];

/**
 * What an answer starts from (Y4): the child and the parents on record, the page's values as they are today (`record`)
 * and as they stand on the form that waits, if one does (`values`), and the areas of the institution the child goes to.
 */
export async function answerFacts(p: Place, q: Db | Tx = db()) {
  const goal = p.next!;
  const [[r], areas] = await Promise.all([
    q
      .select({
        child: getTableColumns(student),
        family: { id: family.id, loginEmail: family.loginEmail, villaDetails: family.villaDetails },
        institutionId: enrolment.institutionId,
        areaId: enrolment.areaId,
        areaName: area.name,
        transportOptIn: enrolment.transportOptIn,
        transportUntil: enrolment.transportUntil,
        pickupPoint: enrolment.pickupPoint,
        pinLat: enrolment.pinLat,
        pinLng: enrolment.pinLng,
        heldPinLat: reRegistration.heldPinLat,
        heldPinLng: reRegistration.heldPinLng,
        sibling: discount.id,
        siblingClaim: sql<
          string | null
        >`(select coalesce(sib.full_name || ', ' || sib.admission_no, a.sibling_claim_text)
          from application a left join student sib on sib.id = a.sibling_student_id where a.id = ${enrolment.applicationId})`,
      })
      .from(enrolment)
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .innerJoin(family, eq(family.id, student.familyId))
      .leftJoin(area, eq(area.id, enrolment.areaId))
      .leftJoin(reRegistration, p.rowId ? eq(reRegistration.id, p.rowId) : sql`false`)
      .leftJoin(discount, and(eq(discount.feePlanId, enrolment.feePlanId), eq(discount.kind, "sibling")))
      .where(eq(enrolment.id, p.enrolmentId)),
    q
      .select({ id: area.id, name: area.name, isActive: area.isActive, monthly: transportRate.monthlyFee })
      .from(area)
      .leftJoin(transportRate, and(eq(transportRate.areaId, area.id), eq(transportRate.academicYearId, goal.year!.id)))
      .where(eq(area.institutionId, goal.institutionId))
      .orderBy(asc(sql`lower(${area.name})`)),
  ]);
  const { child } = r!;
  const formId = waitingForm(p);
  const [parents, [form]] = await Promise.all([
    q.select().from(guardian).where(eq(guardian.familyId, r!.family.id)),
    formId ? q.select().from(application).where(eq(application.id, formId)) : [],
  ]);
  const of = (relation: "father" | "mother") => parents.find((g) => g.relation === relation);
  // each institution has its own areas: at another one it is the area of the same name
  const at =
    goal.institutionId === r!.institutionId
      ? areas.find((a) => a.id === r!.areaId)
      : areas.find((a) => a.isActive && a.name === r!.areaName);
  const record: ReregValues = {
    email: r!.family.loginEmail ?? "",
    fatherMobile: of("father")?.mobile ?? null,
    fatherWhatsapp: of("father")?.whatsapp ?? null,
    fatherEmail: of("father")?.email ?? null,
    motherMobile: of("mother")?.mobile ?? null,
    motherWhatsapp: of("mother")?.whatsapp ?? null,
    motherEmail: of("mother")?.email ?? null,
    areaId: at?.id ?? "",
    villaDetails: r!.family.villaDetails ?? "",
    // a bus stopped this year is not taken up again by itself (Q6)
    transportOptIn: r!.transportOptIn && !r!.transportUntil,
    pickupPoint: r!.pickupPoint,
    healthConditions: child.healthConditions,
    healthAllergies: child.healthAllergies,
    healthMedication: child.healthMedication,
    emiratesId: child.emiratesId,
    emiratesIdValidTo: child.emiratesIdValidTo,
  };
  const values: ReregValues = form
    ? {
        email: form.email,
        fatherMobile: form.fatherMobile,
        fatherWhatsapp: form.fatherWhatsapp,
        fatherEmail: form.fatherEmail,
        motherMobile: form.motherMobile,
        motherWhatsapp: form.motherWhatsapp,
        motherEmail: form.motherEmail,
        areaId: formFits(p) ? form.areaId : record.areaId,
        villaDetails: form.villaDetails,
        transportOptIn: form.transportOptIn,
        pickupPoint: form.pickupPoint,
        healthConditions: saysNothing(form.medicalInfo) ? null : form.medicalInfo,
        healthAllergies: form.healthAllergies,
        healthMedication: form.healthMedication,
        emiratesId: form.emiratesId,
        emiratesIdValidTo: form.emiratesIdValidTo,
      }
    : record;
  return { ...r!, parents, areas, form: form ?? null, fits: formFits(p), record, values };
}

/** When a file was stored: what "Photo: added April 2027" says. */
const storedAt = async (bucket: string, path: string | null) => {
  if (!path) return null;
  const [o] = await db().execute<{ at: string }>(
    sql`select created_at::text as at from storage.objects where bucket_id = ${bucket} and name = ${path}`,
  );
  return o ? today(new Date(o.at)) : null;
};

/**
 * Y4, for one child of this year, as the family and the office see it: what Raiz has, what was sent already, and next
 * year's fees. Null when the child has no place this year or is not to be asked. `to`: for one who left and comes back
 * (`placeNow`). The caller has checked whose child it is.
 */
export async function answerPage(enrolmentId: string, day = today(), to?: string) {
  const at = await placeNow(enrolmentId, day, db(), to);
  if (!at || !at.place.next?.year || at.place.placed) return null;
  const { place: p, now, window } = at;
  // the office answers for a child who waits, or comes back, also where the parents were never asked
  if (!at.waits && !at.left && !window?.reregOpenedAt) return null;
  const goal = p.next!;
  const year = goal.year!;
  const closes = window?.reregCloses ?? now.endDate;
  const f = await answerFacts(p);
  const priced = f.areas.flatMap((a) => (a.monthly === null ? [] : [{ id: a.id, area: a.name, monthly: a.monthly }]));
  const form = f.fits && (!at.left || f.form!.gradeId === goal.gradeId) ? f.form! : null;
  const begun = year.startDate <= day;
  const plan = await loadPlan(db(), {
    feePlanId: form?.feePlanId ?? null,
    institutionId: goal.institutionId,
    academicYearId: year.id,
    gradeId: form?.gradeId ?? goal.gradeId,
    admissionType: "re_registration",
    // with any area's transport, so that its months are the plan's; each area's own price is put in below
    transportOptIn: priced.length > 0,
    areaId: priced[0]?.id ?? "",
    admissionDate: form?.admissionDate ?? ((at.left || at.waits) && begun ? day : year.startDate),
  });
  const discounted = f.sibling !== null && f.form?.siblingVerdict !== "not_eligible";
  const input = plan.input && (discounted ? withSibling(plan.input) : plan.input);
  const [photoAdded, [map]] = await Promise.all([
    storedAt("photos", f.form?.photoPath ?? f.child.photoPath),
    db()
      .select({ lat: institution.mapLat, lng: institution.mapLng })
      .from(institution)
      .where(eq(institution.id, goal.institutionId)),
  ]);
  const pin = (lat: number | null, lng: number | null) => (lat !== null && lng !== null ? { lat, lng } : null);
  const school = pin(map!.lat, map!.lng);
  const named = (relation: "father" | "mother") => f.parents.find((g) => g.relation === relation)?.fullName ?? null;
  return {
    enrolmentId,
    familyId: f.family.id,
    name: p.name,
    now: formatClass(p.grade, p.division),
    next: at.left ? formatGrade(goal.grade) : nextLabel(p),
    /** Of the form that waits, 0 without one: an answer from an older page is refused. */
    version: f.form?.version ?? 0,
    institution: goal.institution,
    /** The institution that asks: this year's. */
    askedBy: now.institutionId,
    year: { label: year.label, startDate: year.startDate, endDate: year.endDate },
    /** That year has begun: what waits for its first day counts from the day after the approval. */
    begun,
    closes,
    asked: p.askedAt !== null,
    ...questionState({ answer: p.answer, formStatus: p.formStatus, placed: p.placed, closes }, day),
    father: named("father"),
    mother: named("mother"),
    /** Without the Emirates ID's number: a parent's page never reads one, and a new card has the same. */
    values: { ...f.values, emiratesId: null },
    hasEmiratesId: f.values.emiratesId !== null,
    photoAdded,
    emiratesIdSent: !!f.form?.emiratesIdDocPath,
    pin: pin(f.pinLat, f.pinLng),
    /** Placed for next year on the form that waits. */
    heldPin: f.form ? pin(f.heldPinLat, f.heldPinLng) : null,
    school: school && { ...school, label: "School" },
    areas: f.areas
      .filter((a) => a.isActive || a.id === f.values.areaId)
      .map((a) => ({ id: a.id, name: a.name, monthly: a.monthly })),
    /** Next year's fees without transport (`none`, also for an area with no price), and with it by area. */
    fees: input && {
      none: reregTable(input, null),
      byArea: Object.fromEntries(priced.map(({ id, ...t }) => [id, reregTable(input, t)])),
    },
    sibling: input?.discounts?.find((d) => d.kind === "sibling")?.percent ?? null,
  };
}
export type AnswerPage = NonNullable<Awaited<ReturnType<typeof answerPage>>>;
