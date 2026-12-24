// Re-registration (stage 5, DR-49), read: each child with a place in an institution's year, what the next year is for
// them, and what the opening needs. `lib/workflows/reregistration.ts` writes it.
import { and, asc, eq, getTableColumns, gt, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import { questionState, reregTable, withSibling, type ReregValues } from "@/lib/applications/rereg";
import { saysNothing } from "@/lib/applications/to-student";
import { visibleInstitutions } from "@/lib/auth/profile";
import type { AuthUser } from "@/lib/authz";
import { formatClass, formatGrade, formatYear } from "@/lib/format";
import { openingYear, yearAfter, yearFollowing } from "@/lib/years";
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
  reRegistration,
  student,
  transportRate,
  tuitionRate,
  userProfile,
} from "./schema";
import { yearsOf, type InstitutionYear } from "./years";

const formGrade = alias(grade, "form_grade");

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
        reason: reRegistration.reason,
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
      .leftJoin(reRegistration, eq(reRegistration.enrolmentId, enrolment.id))
      .leftJoin(userProfile, eq(userProfile.userId, reRegistration.staysBy))
      .leftJoin(application, eq(application.id, reRegistration.applicationId))
      .leftJoin(formGrade, eq(formGrade.id, application.gradeId))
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
const nextLabel = (p: Place) =>
  formFits(p) && p.formGradeId !== p.next!.gradeId
    ? formatGrade(p.formGrade!)
    : `${formatGrade(p.next!.grade)}${p.staysAt ? " again" : ""}`;

/** One child's place of this year with what next year is for them, and the window they are asked in; null without one. */
export async function placeNow(enrolmentId: string, day = today(), q: Db | Tx = db()) {
  const [e] = await q
    .select({ institutionId: enrolment.institutionId })
    .from(enrolment)
    .where(eq(enrolment.id, enrolmentId));
  if (!e) return null;
  const { now, next: window } = await reregYears(e.institutionId, day, q);
  if (!now || !window) return null;
  const [place] = await placesOf(now, q, enrolmentId);
  return place ? { now, window, place } : null;
}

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

/** The question on a family's Home (Y3): each child asked, the eldest first, and where their answer stands on `day`. */
export async function familyQuestions(familyId: string, day = today()) {
  const asked = await askedChildren(eq(student.familyId, familyId));
  const found = await Promise.all(
    asked.map(async (c) => {
      const at = await placeNow(c.enrolmentId, day);
      // another year has begun, or a mark taken off since lets them finish
      if (!at || (!at.place.next && !at.place.placed)) return [];
      const { place: p, now } = at;
      const later = p.placed ? await placeAfter(p.studentId, now.endDate) : undefined;
      return [
        {
          enrolmentId: p.enrolmentId,
          name: p.name,
          institution: c.institution,
          phone: c.phone,
          now: formatClass(p.grade, p.division),
          next: later ? formatGrade(later.grade) : nextLabel(p),
          letterId: later?.letterId ?? null,
          closes: c.closes!,
          endDate: now.endDate,
          ...questionState({ answer: p.answer, formStatus: p.formStatus, placed: p.placed, closes: c.closes! }, day),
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
      .leftJoin(reRegistration, eq(reRegistration.enrolmentId, enrolment.id))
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
 * year's fees. Null when the child has no place this year or is not to be asked. The caller has checked whose child it is.
 */
export async function answerPage(enrolmentId: string, day = today()) {
  const at = await placeNow(enrolmentId, day);
  if (!at || !at.place.next?.year || at.place.placed || !at.window.reregOpenedAt) return null;
  const { place: p, now, window } = at;
  const goal = p.next!;
  const year = goal.year!;
  const f = await answerFacts(p);
  const priced = f.areas.flatMap((a) => (a.monthly === null ? [] : [{ id: a.id, area: a.name, monthly: a.monthly }]));
  const form = f.fits ? f.form! : null;
  const plan = await loadPlan(db(), {
    feePlanId: form?.feePlanId ?? null,
    institutionId: goal.institutionId,
    academicYearId: year.id,
    gradeId: form?.gradeId ?? goal.gradeId,
    admissionType: "re_registration",
    // with any area's transport, so that its months are the plan's; each area's own price is put in below
    transportOptIn: priced.length > 0,
    areaId: priced[0]?.id ?? "",
    admissionDate: form?.admissionDate ?? year.startDate,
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
    next: nextLabel(p),
    /** Of the form that waits, 0 without one: an answer from an older page is refused. */
    version: f.form?.version ?? 0,
    institution: goal.institution,
    /** The institution that asks: this year's. */
    askedBy: now.institutionId,
    year: { label: year.label, startDate: year.startDate, endDate: year.endDate },
    closes: window.reregCloses!,
    asked: p.askedAt !== null,
    ...questionState(
      { answer: p.answer, formStatus: p.formStatus, placed: p.placed, closes: window.reregCloses! },
      day,
    ),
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
