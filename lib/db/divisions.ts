import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { visibleInstitutions } from "@/lib/auth/profile";
import type { AuthUser } from "@/lib/authz";
import { currentYear } from "./applications";
import { db } from "./client";
import {
  academicYear,
  division,
  enrolment,
  grade,
  institution,
  institutionProgram,
  program,
  staffMember,
  student,
} from "./schema";

/** The institution a division belongs to: what every division action authorizes against. Null when unknown. */
export const divisionInstitution = async (id: string) =>
  (await db().select({ i: division.institutionId }).from(division).where(eq(division.id, id)))[0]?.i ?? null;

/** Students in a division: Enrolled (a withdrawn student leaves the roll and frees the place). */
const seated = sql<number>`(select count(*)::int from enrolment e where e.division_id = ${division.id} and e.status = 'enrolled')`;

/**
 * The roll, alphabetical (roll number = place in that order, computed on read). Cards: "photo_pending" without a
 * photo, "generated" once an ID card exists (M8), otherwise null.
 */
export async function rollOf(divisionId: string) {
  const rows = await db()
    .select({
      enrolmentId: enrolment.id,
      admissionNo: student.admissionNo,
      name: student.fullName,
      photoPath: student.photoPath,
      hasCards: sql<boolean>`exists (select 1 from document d where d.enrolment_id = ${enrolment.id} and d.kind = 'id_card')`,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .where(and(eq(enrolment.divisionId, divisionId), eq(enrolment.status, "enrolled")))
    .orderBy(asc(student.fullName), asc(student.admissionNo));
  return rows.map(({ photoPath, hasCards, ...r }, i) => ({
    ...r,
    roll: i + 1,
    cards: !photoPath ? ("photo_pending" as const) : hasCards ? ("generated" as const) : null,
  }));
}

/**
 * Screen 8: what one user may see for one institution, grade and the current year. Picks outside the user's scope fall
 * back to their first institution, grade and division, so a crafted id shows nothing of another centre.
 */
export async function divisionScreen(
  user: AuthUser,
  pick: { institutionId?: string; gradeId?: string; divisionId?: string },
) {
  const [institutions, year] = await Promise.all([visibleInstitutions(user), currentYear()]);
  const inst = institutions.find((i) => i.id === pick.institutionId) ?? institutions[0] ?? null;
  const empty = {
    institutions,
    year,
    institution: inst,
    grades: [],
    grade: null,
    divisions: [],
    queue: [],
    teachers: [],
  };
  if (!inst || !year) return { ...empty, division: null, roll: [] };
  const grades = await db()
    .select({ id: grade.id, name: grade.name })
    .from(grade)
    .innerJoin(program, eq(program.id, grade.programId))
    .innerJoin(
      institutionProgram,
      and(eq(institutionProgram.programId, grade.programId), eq(institutionProgram.institutionId, inst.id)),
    )
    .where(eq(grade.isActive, true))
    .orderBy(asc(program.name), asc(grade.sequence));
  const g = grades.find((x) => x.id === pick.gradeId) ?? grades[0] ?? null;
  if (!g) return { ...empty, grades, division: null, roll: [] };

  const [divisions, queue, teachers] = await Promise.all([
    db()
      .select({
        id: division.id,
        name: division.name,
        capacity: division.capacity,
        classTeacherId: division.classTeacherId,
        teacher: staffMember.fullName,
        allocated: seated,
      })
      .from(division)
      .leftJoin(staffMember, eq(staffMember.id, division.classTeacherId))
      .where(and(eq(division.institutionId, inst.id), eq(division.academicYearId, year.id), eq(division.gradeId, g.id)))
      .orderBy(asc(division.name)),
    db()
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
          eq(enrolment.academicYearId, year.id),
          eq(enrolment.gradeId, g.id),
          eq(enrolment.status, "approved"),
          isNull(enrolment.divisionId),
        ),
      )
      .orderBy(asc(student.fullName)),
    db()
      .select({ id: staffMember.id, fullName: staffMember.fullName, isActive: staffMember.isActive })
      .from(staffMember)
      .where(eq(staffMember.institutionId, inst.id))
      .orderBy(asc(staffMember.fullName)),
  ]);
  const sel = divisions.find((d) => d.id === pick.divisionId) ?? divisions[0] ?? null;
  return {
    institutions,
    year,
    institution: inst,
    grades,
    grade: g,
    divisions,
    queue,
    teachers,
    division: sel,
    roll: sel ? await rollOf(sel.id) : [],
  };
}

/** The print view of a class list: the division with its centre, year, grade and teacher. Null when unknown. */
export async function classList(divisionId: string) {
  const [d] = await db()
    .select({
      id: division.id,
      name: division.name,
      institutionId: division.institutionId,
      institution: institution.name,
      year: academicYear.label,
      grade: grade.name,
      teacher: staffMember.fullName,
    })
    .from(division)
    .innerJoin(institution, eq(institution.id, division.institutionId))
    .innerJoin(academicYear, eq(academicYear.id, division.academicYearId))
    .innerJoin(grade, eq(grade.id, division.gradeId))
    .leftJoin(staffMember, eq(staffMember.id, division.classTeacherId))
    .where(eq(division.id, divisionId));
  return d ? { ...d, roll: await rollOf(d.id) } : null;
}
