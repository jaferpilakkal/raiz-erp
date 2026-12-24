import { and, asc, countDistinct, desc, eq, inArray, isNull, lt, notInArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { cameFrom, countMoves, moveOf, type MovingChild } from "@/lib/applications/class-move";
import { visibleInstitutions } from "@/lib/auth/profile";
import { authorize, type AuthUser } from "@/lib/authz";
import type { CardSnapshot } from "@/lib/documents/cards";
import { formatClass } from "@/lib/format";
import { today } from "./applications";
import { classWaits } from "./class-shown";
import { db } from "./client";
import { latestDocument } from "./documents";
import { classTeacherOf } from "./hr/staff";
import { placesOf, reregYears, waitingForm, type Next } from "./reregistration";
import {
  academicYear,
  division,
  document,
  enrolment,
  grade,
  guardian,
  institution,
  program,
  staffMember,
  student,
} from "./schema";
import { openingYears, pickYears } from "./years";

/** The institution a division belongs to: what every division action authorizes against. Null when unknown. */
export const divisionInstitution = async (id: string) =>
  (
    await db()
      .select({ i: division.institutionId })
      .from(division)
      .where(and(eq(division.id, id), isNull(division.removedAt)))
  )[0]?.i ?? null;

/** The divisions of one institution's grade and year, by name: where a student may move (screen 12, ADR-022). */
export const gradeDivisions = (p: { institutionId: string; academicYearId: string; gradeId: string }) =>
  db()
    .select({ id: division.id, name: division.name })
    .from(division)
    .where(
      and(
        eq(division.institutionId, p.institutionId),
        eq(division.academicYearId, p.academicYearId),
        eq(division.gradeId, p.gradeId),
        isNull(division.removedAt),
      ),
    )
    .orderBy(asc(division.name));

/**
 * Students in a division: Enrolled (a withdrawn student leaves the roll and frees the place). The table is named, since
 * Drizzle prints a bare "id" in a query without joins, which the subquery would read as its own enrolment's id.
 */
const seated = sql<number>`(select count(*)::int from enrolment e where e.division_id = ${division}.id and e.status = 'enrolled')`;

const father = alias(guardian, "father");
const mother = alias(guardian, "mother");

/**
 * The roll, alphabetical (roll number = place in that order, computed on read), each student with the parents' names
 * and mobiles the class list prints (the owner, 8 Dec 2026). Cards: "photo_pending" without a
 * photo, "generated" once an ID card exists (M8), otherwise null.
 */
export async function rollOf(divisionId: string) {
  const rows = await db()
    .select({
      enrolmentId: enrolment.id,
      admissionNo: student.admissionNo,
      name: student.fullName,
      photoPath: student.photoPath,
      father: father.fullName,
      fatherMobile: father.mobile,
      mother: mother.fullName,
      motherMobile: mother.mobile,
      hasCards: sql<boolean>`exists (select 1 from document d where d.enrolment_id = ${enrolment.id} and d.kind = 'id_card')`,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .leftJoin(father, and(eq(father.familyId, student.familyId), eq(father.relation, "father")))
    .leftJoin(mother, and(eq(mother.familyId, student.familyId), eq(mother.relation, "mother")))
    .where(and(eq(enrolment.divisionId, divisionId), eq(enrolment.status, "enrolled")))
    .orderBy(asc(student.fullName), asc(student.admissionNo));
  return rows.map(({ photoPath, hasCards, ...r }, i) => ({
    ...r,
    roll: i + 1,
    cards: !photoPath ? ("photo_pending" as const) : hasCards ? ("generated" as const) : null,
  }));
}

const wasPlace = alias(enrolment, "was_place");
const wasYear = alias(academicYear, "was_year");

/** Y7's From: where the children of each of these classes were the year before, by class; one that nobody came to is left out. */
async function fromOf(divisionIds: string[]) {
  if (!divisionIds.length) return new Map<string, string>();
  const rows = await db()
    .selectDistinctOn([enrolment.id], {
      divisionId: enrolment.divisionId,
      grade: grade.name,
      division: division.name,
      stays: sql<boolean>`${wasPlace.gradeId} = ${enrolment.gradeId}`,
    })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(
      wasPlace,
      and(eq(wasPlace.studentId, enrolment.studentId), inArray(wasPlace.status, ["approved", "enrolled", "completed"])),
    )
    .innerJoin(wasYear, and(eq(wasYear.id, wasPlace.academicYearId), lt(wasYear.startDate, academicYear.startDate)))
    .innerJoin(grade, eq(grade.id, wasPlace.gradeId))
    .leftJoin(division, eq(division.id, wasPlace.divisionId))
    .where(and(inArray(enrolment.divisionId, divisionIds), eq(enrolment.status, "enrolled")))
    .orderBy(enrolment.id, desc(wasYear.startDate));
  return new Map(
    [...Map.groupBy(rows, (r) => r.divisionId!)].flatMap(([id, own]) => {
      const from = cameFrom(own);
      return from ? [[id, from] as const] : [];
    }),
  );
}

/**
 * Screen 8: what one user may see of a school year (each institution's own current one until another is picked, Y7): one
 * institution's grade, or every division of the user's institutions ("all", owner, 7 Dec 2026). Picks outside the user's
 * scope fall back to their first institution, grade and division, so a crafted id shows nothing of another centre. The
 * queue and a new division need one grade.
 */
export async function divisionScreen(
  user: AuthUser,
  pick: { institutionId?: string; gradeId?: string; divisionId?: string; year?: string },
) {
  const institutions = await visibleInstitutions(user, "division.manage");
  const allInstitutions = pick.institutionId === "all" && institutions.length > 1;
  const inst = allInstitutions
    ? null
    : (institutions.find((i) => i.id === pick.institutionId) ?? institutions[0] ?? null);
  const scope = inst ? [inst.id] : institutions.map((i) => i.id);
  const year = await pickYears(user, "division.manage", { institutionId: inst?.id, year: pick.year }, today());
  const { labels: years, yearIds } = year;
  const empty = {
    institutions,
    years,
    year,
    /** The year after this one is on the page: its classes show where their children come from (Y7). */
    from: null,
    movesClasses: false,
    allInstitutions,
    allGrades: allInstitutions,
    institution: inst,
    grades: [],
    grade: null,
    divisions: [],
    queue: [],
    teachers: [],
    division: null,
    unlisted: false,
    roll: [],
  };
  if ((!inst && !allInstitutions) || !years.length) return empty;
  const grades = inst
    ? await db()
        .select({ id: grade.id, name: grade.name, on: sql<boolean>`${grade.isActive} and ${program.isActive}` })
        .from(grade)
        .innerJoin(program, eq(program.id, grade.programId))
        .where(
          and(
            eq(grade.institutionId, inst.id),
            // one switched off is still listed while it has children these years: their classes are still looked after
            or(
              and(eq(grade.isActive, true), eq(program.isActive, true)),
              inArray(
                grade.id,
                db()
                  .select({ id: enrolment.gradeId })
                  .from(enrolment)
                  .where(
                    and(
                      inArray(enrolment.academicYearId, yearIds),
                      inArray(enrolment.status, ["approved", "enrolled"]),
                    ),
                  ),
              ),
            ),
          ),
        )
        .orderBy(asc(program.name), asc(grade.sequence))
    : [];
  const allGrades = allInstitutions || pick.gradeId === "all";
  const g = allGrades ? null : (grades.find((x) => x.id === pick.gradeId) ?? grades[0] ?? null);
  if (!allGrades && !g) return { ...empty, grades };

  const rows = (where: SQL | undefined) =>
    db()
      .select({
        id: division.id,
        name: division.name,
        capacity: division.capacity,
        classTeacherId: division.classTeacherId,
        classTeacherSince: division.classTeacherSince,
        teacher: staffMember.fullName,
        allocated: seated,
        institutionId: division.institutionId,
        institution: institution.name,
        grade: grade.name,
        year: academicYear.label,
      })
      .from(division)
      .innerJoin(institution, eq(institution.id, division.institutionId))
      .innerJoin(academicYear, eq(academicYear.id, division.academicYearId))
      .innerJoin(grade, eq(grade.id, division.gradeId))
      .innerJoin(program, eq(program.id, grade.programId))
      .leftJoin(staffMember, eq(staffMember.id, division.classTeacherId))
      .where(and(inArray(division.institutionId, scope), isNull(division.removedAt), where))
      .orderBy(asc(institution.name), asc(program.name), asc(grade.sequence), asc(division.name));
  const [divisions, queue, [unlisted]] = await Promise.all([
    rows(and(inArray(division.academicYearId, yearIds), g ? eq(division.gradeId, g.id) : undefined)),
    inst && g
      ? db()
          .select({
            id: enrolment.id,
            admissionNo: student.admissionNo,
            name: student.fullName,
            admissionType: enrolment.admissionType,
          })
          .from(enrolment)
          .innerJoin(student, eq(student.id, enrolment.studentId))
          .where(
            and(
              eq(enrolment.institutionId, inst.id),
              inArray(enrolment.academicYearId, yearIds),
              eq(enrolment.gradeId, g.id),
              eq(enrolment.status, "approved"),
              isNull(enrolment.divisionId),
            ),
          )
          .orderBy(asc(student.fullName))
      : [],
    // a class no list here can hold (another year's, or of a grade switched off) still opens by its link: the
    // dashboard's "Choose" must never open somebody else's record instead
    z.uuid().safeParse(pick.divisionId).success
      ? rows(
          and(
            eq(division.id, pick.divisionId!),
            or(notInArray(division.academicYearId, yearIds), eq(grade.isActive, false)),
          ),
        )
      : [],
  ]);
  const sel = divisions.find((d) => d.id === pick.divisionId) ?? unlisted ?? divisions[0] ?? null;
  // the record's teachers are its own institution's; with one institution chosen, also the new division's
  const teachersOf = sel?.institutionId ?? inst?.id;
  const [teachers, roll, from, movesClasses] = await Promise.all([
    teachersOf
      ? db()
          .select({
            id: staffMember.id,
            fullName: staffMember.fullName,
            isActive: sql<boolean>`(${classTeacherOf(teachersOf)})`, // can be chosen
          })
          .from(staffMember)
          .where(
            or(classTeacherOf(teachersOf), sel?.classTeacherId ? eq(staffMember.id, sel.classTeacherId) : undefined),
          )
          .orderBy(asc(staffMember.fullName))
      : [],
    sel ? rollOf(sel.id) : [],
    year.coming ? fromOf(divisions.map((d) => d.id)) : null,
    // next year's page of one institution, for whoever allocates there, moves whole classes (Y7)
    inst && year.coming && authorize(user, "enrolment.allocate", { institutionId: inst.id }).ok
      ? reregYears(inst.id).then(({ next }) => next?.id === yearIds[0])
      : false,
  ]);
  return {
    institutions,
    years,
    year,
    from,
    movesClasses,
    allInstitutions,
    allGrades,
    institution: inst,
    grades,
    grade: g,
    divisions,
    queue,
    teachers,
    division: sel,
    /** The record is of a class that is not on the list: its title says whose. */
    unlisted: !!sel && !divisions.includes(sel),
    roll,
  };
}

/**
 * "Move a whole class" (Y7): a class of this year (`fromId`) whose children go to one of next year's (`toId`). The classes
 * offered are the institution's own and those of a grade that moves up to it (KG 2 of Raiz Global, whose children are
 * only counted here), and for one of them next year's classes its children can go to: of the next grade, or the same one
 * for those who stay. Null without a next year. `moving` are the places to allocate, the approved ones without a class.
 */
export async function classMove(
  user: AuthUser,
  pick: { institutionId: string; fromId?: string; toId?: string },
  day = today(),
) {
  if (!authorize(user, "enrolment.allocate", { institutionId: pick.institutionId }).ok) return null;
  const { next } = await reregYears(pick.institutionId, day);
  if (!next) return null;
  const goesHere = (n: Next | null | undefined) => n?.institutionId === pick.institutionId && n.year?.id === next.id;
  const children = (await Promise.all((await openingYears(null, day)).map((y) => placesOf(y))))
    .flat()
    .filter((p) => p.divisionId && (goesHere(p.again) || goesHere(p.up)));
  const classes = Map.groupBy(children, (p) => p.divisionId!);
  const from = pick.fromId ? classes.get(pick.fromId) : undefined;
  const goals = from ? [from[0]!.up, from[0]!.again].flatMap((n) => (n && goesHere(n) ? n.gradeId : [])) : [];
  const targets = goals.length
    ? await db()
        .select({
          id: division.id,
          name: division.name,
          gradeId: grade.id,
          grade: grade.name,
          capacity: division.capacity,
          allocated: seated,
        })
        .from(division)
        .innerJoin(grade, eq(grade.id, division.gradeId))
        .where(and(eq(division.academicYearId, next.id), inArray(grade.id, goals), isNull(division.removedAt)))
        .orderBy(desc(grade.sequence), asc(division.name))
    : [];
  const to = targets.find((t) => t.id === pick.toId);
  const placed =
    from && to
      ? await db()
          .select({
            id: enrolment.id,
            studentId: enrolment.studentId,
            gradeId: enrolment.gradeId,
            grade: grade.name,
            divisionId: enrolment.divisionId,
          })
          .from(enrolment)
          .innerJoin(grade, eq(grade.id, enrolment.gradeId))
          .where(
            and(
              eq(enrolment.academicYearId, next.id),
              inArray(enrolment.status, ["approved", "enrolled"]),
              inArray(
                enrolment.studentId,
                from.map((p) => p.studentId),
              ),
            ),
          )
      : [];
  const moves: (MovingChild & { place?: (typeof placed)[number] })[] = (from ?? []).map((p) => ({
    gradeId: p.gradeId,
    grade: p.grade,
    next: p.next,
    answer: p.answer,
    waits: !!waitingForm(p),
    place: placed.find((e) => e.studentId === p.studentId),
  }));
  return {
    next,
    /** This year's classes, the institution's own first; another institution's is named with it. */
    classes: [...classes]
      .map(([id, [p]]) => ({
        id,
        own: goesHere(p!.again),
        label: formatClass(p!.grade, p!.division),
        institution: p!.again.institution,
      }))
      .sort((a, b) => Number(b.own) - Number(a.own)),
    fromId: from ? pick.fromId! : null,
    targets,
    to: to ?? null,
    total: moves.length,
    lines: to ? countMoves(moves, to) : [],
    moving: to ? moves.filter((m) => moveOf(m, to).why === "moves").map((m) => m.place!.id) : [],
  };
}
export type ClassMove = NonNullable<Awaited<ReturnType<typeof classMove>>>;

/**
 * Of these children, just given a class, those whose parents are told of it by mail: a class of next year shows to the
 * parents of a child at Raiz this year from its first day (Y7), so no mail names it before.
 */
export async function toldOfClass(enrolmentIds: string[], day = today()) {
  const rows = await db()
    .select({ id: enrolment.id })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(and(inArray(enrolment.id, enrolmentIds), classWaits(day)));
  const later = new Set(rows.map((r) => r.id));
  return enrolmentIds.filter((id) => !later.has(id));
}

/**
 * Every approved student of the user's institutions still waiting for a division in the year picked (each institution's
 * current one until then), across all grades, each with the divisions of their own grade and year (owner, 23 Nov 2026:
 * allocate from one list, not grade by grade).
 */
export async function allocationQueue(user: AuthUser, pick: { year?: string } = {}) {
  const institutions = await visibleInstitutions(user, "enrolment.allocate");
  const ids = institutions.map((i) => i.id);
  const year = await pickYears(user, "enrolment.allocate", pick, today());
  const { labels: years, yearIds } = year;
  if (!years.length) return { institutions, years, year, rows: [] };
  const [rows, divisions] = await Promise.all([
    db()
      .select({
        id: enrolment.id,
        admissionNo: student.admissionNo,
        name: student.fullName,
        admissionType: enrolment.admissionType,
        institutionId: enrolment.institutionId,
        gradeId: enrolment.gradeId,
        grade: grade.name,
      })
      .from(enrolment)
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .innerJoin(grade, eq(grade.id, enrolment.gradeId))
      .innerJoin(program, eq(program.id, grade.programId))
      .where(
        and(
          inArray(enrolment.institutionId, ids),
          inArray(enrolment.academicYearId, yearIds),
          eq(enrolment.status, "approved"),
          isNull(enrolment.divisionId),
        ),
      )
      .orderBy(asc(program.name), asc(grade.sequence), asc(student.fullName)),
    db()
      .select({
        id: division.id,
        name: division.name,
        capacity: division.capacity,
        allocated: seated,
        institutionId: division.institutionId,
        gradeId: division.gradeId,
      })
      .from(division)
      .where(
        and(
          inArray(division.institutionId, ids),
          inArray(division.academicYearId, yearIds),
          isNull(division.removedAt),
        ),
      )
      .orderBy(asc(division.name)),
  ]);
  return {
    institutions,
    years,
    year,
    rows: rows.map((r) => ({
      ...r,
      divisions: divisions.filter((d) => d.institutionId === r.institutionId && d.gradeId === r.gradeId),
    })),
  };
}

/**
 * The "Allocated" dialog on /allocate (owner, 24 Nov 2026): the student just allocated, their division (allocated /
 * capacity, so over capacity shows) and their current ID and OT cards. Null when malformed, unknown, not Enrolled in a
 * division, or outside the user's `enrolment.allocate` scope: the page then shows no dialog.
 */
export async function allocatedStudent(user: AuthUser, enrolmentId: string) {
  if (!z.uuid().safeParse(enrolmentId).success) return null;
  const [e] = await db()
    .select({
      institutionId: enrolment.institutionId,
      name: student.fullName,
      admissionNo: student.admissionNo,
      grade: grade.name,
      division: division.name,
      allocated: seated,
      capacity: division.capacity,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .innerJoin(division, eq(division.id, enrolment.divisionId))
    .where(and(eq(enrolment.id, enrolmentId), eq(enrolment.status, "enrolled")));
  if (!e || !authorize(user, "enrolment.allocate", { institutionId: e.institutionId }).ok) return null;
  const [idCard, otCard] = await Promise.all([
    latestDocument(db(), enrolmentId, "id_card"),
    latestDocument(db(), enrolmentId, "ot_card"),
  ]);
  return idCard && otCard ? { ...e, idCard: idCard.id, otCard: otCard.id } : null;
}

/** The print view of a class list: the division with its centre, year, grade and teacher. Null when unknown. */
export async function classList(divisionId: string) {
  const [d] = await db()
    .select({
      id: division.id,
      name: division.name,
      institutionId: division.institutionId,
      gradeId: division.gradeId,
      institution: institution.name,
      year: academicYear.label,
      grade: grade.name,
      teacher: staffMember.fullName,
      teacherSince: division.classTeacherSince,
    })
    .from(division)
    .innerJoin(institution, eq(institution.id, division.institutionId))
    .innerJoin(academicYear, eq(academicYear.id, division.academicYearId))
    .innerJoin(grade, eq(grade.id, division.gradeId))
    .leftJoin(staffMember, eq(staffMember.id, division.classTeacherId))
    .where(and(eq(division.id, divisionId), isNull(division.removedAt)));
  return d ? { ...d, roll: await rollOf(d.id) } : null;
}

/**
 * Screen 9: a division's cards. How many Enrolled students have each card, how many still wait for a photo, and the
 * current cards of the first student on the roll as previews. Null when the division is unknown.
 */
export async function cardsScreen(divisionId: string) {
  const [list, counts] = await Promise.all([
    classList(divisionId),
    db()
      .select({ kind: document.kind, n: countDistinct(document.enrolmentId) })
      .from(document)
      .innerJoin(enrolment, eq(enrolment.id, document.enrolmentId))
      .where(
        and(
          eq(enrolment.divisionId, divisionId),
          eq(enrolment.status, "enrolled"),
          inArray(document.kind, ["id_card", "ot_card"]),
        ),
      )
      .groupBy(document.kind),
  ]);
  if (!list) return null;
  const n = (kind: string) => counts.find((c) => c.kind === kind)?.n ?? 0;
  const first = list.roll[0];
  const [id, ot] = first
    ? await Promise.all([
        latestDocument(db(), first.enrolmentId, "id_card"),
        latestDocument(db(), first.enrolmentId, "ot_card"),
      ])
    : [null, null];
  return {
    ...list,
    generated: { id: n("id_card"), ot: n("ot_card") },
    photoPending: list.roll.filter((r) => r.cards === "photo_pending").length,
    preview: { id: (id?.snapshot ?? null) as CardSnapshot | null, ot: (ot?.snapshot ?? null) as CardSnapshot | null },
  };
}
