// The Year end page (stage 5, Y9; gap 13): what is still open of an institution's year, what the night of its last day
// does with each child, and the children who wait for a decision after it.
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { visibleInstitutions } from "@/lib/auth/profile";
import { may, type AuthUser } from "@/lib/authz";
import { formatClass } from "@/lib/format";
import { today } from "./applications";
import { db } from "./client";
import {
  answersOf,
  completed,
  contactsOf,
  placesOf,
  reregYears,
  waiting,
  waitingForm,
  type Place,
} from "./reregistration";
import { division, enrolment, grade, student } from "./schema";
import { yearsOf } from "./years";

/**
 * What the night does with each child of the year (Y9): moves up, leaves or finishes; the others wait, among them those
 * whose answer the office has not approved yet (`sent`) or has rejected.
 */
export function nightOf(places: Place[]) {
  const { re_registered, not_coming_back, finish, not_answered } = answersOf(places);
  return {
    placed: re_registered.filter((p) => p.placed),
    notComing: not_coming_back,
    finish,
    unanswered: not_answered,
    sent: re_registered.filter((p) => !p.placed && waitingForm(p)),
    rejected: re_registered.filter((p) => !p.placed && !waitingForm(p)),
  };
}

/** The children of these institutions who wait for the institution admin's decision, by class and name. */
async function waitingAt(institutionIds: string[], day: string, q = db()) {
  if (!institutionIds.length) return [];
  const rows = await q
    .select({ id: enrolment.id, yearId: enrolment.academicYearId })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .where(and(inArray(enrolment.institutionId, institutionIds), waiting));
  if (!rows.length) return [];
  const ids = new Set(rows.map((r) => r.id));
  const years = (await yearsOf(institutionIds)).filter((y) => rows.some((r) => r.yearId === y.id));
  const lists = await Promise.all(
    years.map(async (year) =>
      (await placesOf(year, q, undefined, { also: completed, day }))
        .filter((p) => ids.has(p.enrolmentId))
        .map((p) => ({ ...p, year })),
    ),
  );
  const places = lists.flat();
  const contacts = await contactsOf(places);
  return places.map((p) => ({ ...p, parent: contacts.get(p.familyId)! }));
}

/** Y9 of one institution. A pick outside the user's scope falls back to their first, so a crafted id shows nothing. */
export async function yearEndScreen(user: AuthUser, pick: { institutionId?: string }, day = today()) {
  const institutions = await visibleInstitutions(user, "yearend.decide");
  const inst = institutions.find((i) => i.id === pick.institutionId) ?? institutions[0] ?? null;
  const { now, next } = inst ? await reregYears(inst.id, day) : { now: null, next: null };
  // after the last year there is, its night has come and nothing of it is still open
  const year = now && now.endDate >= day ? now : null;
  const [places, noClass, noTeacher, waitingNow] = await Promise.all([
    year ? placesOf(year, db(), undefined, { also: completed }) : [],
    year && next
      ? db().$count(enrolment, and(eq(enrolment.academicYearId, next.id), eq(enrolment.status, "approved")))
      : 0,
    year && next
      ? db()
          .select({ grade: grade.name, name: division.name })
          .from(division)
          .innerJoin(grade, eq(grade.id, division.gradeId))
          .where(and(eq(division.academicYearId, next.id), isNull(division.removedAt), isNull(division.classTeacherId)))
          .orderBy(asc(grade.sequence), asc(sql`lower(${division.name})`))
      : [],
    inst ? waitingAt([inst.id], day) : [],
  ]);
  return {
    institutions,
    institution: inst,
    year,
    next,
    night: nightOf(places),
    all: places.length,
    /** Next year's places without a class (gap 16), and its classes without a class teacher. */
    noClass,
    noTeacher: noTeacher.map((d) => formatClass(d.grade, d.name)),
    waiting: waitingNow,
  };
}
export type YearEndScreen = Awaited<ReturnType<typeof yearEndScreen>>;

/** Whether the Students page links Year end (gap 13): in a year's last month, and while a child waits. */
export async function yearEndNear(user: AuthUser, day = today()) {
  if (!may(user, "yearend.decide")) return false;
  const ids = (await visibleInstitutions(user, "yearend.decide")).map((i) => i.id);
  const years = await yearsOf(ids);
  if (years.some((y) => day <= y.endDate && day.slice(0, 7) === y.endDate.slice(0, 7))) return true;
  const [w] = await db()
    .select({ id: enrolment.id })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .where(and(inArray(enrolment.institutionId, ids), waiting))
    .limit(1);
  return !!w;
}
