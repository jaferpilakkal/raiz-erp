// What My class (T6) shows. The columns are named one by one: a class teacher sees no fee, document or office note.
import { and, asc, eq, gte, inArray, isNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { saysNothing } from "@/lib/applications/to-student";
import { today } from "@/lib/db/applications";
import { db, type Db, type Tx } from "@/lib/db/client";
import { academicYear, division, enrolment, grade, guardian, institution, staffMember, student } from "@/lib/db/schema";
import { formatClass } from "@/lib/format";
import { classOfDivision } from "./classes";

const father = alias(guardian, "father");
const mother = alias(guardian, "mother");

const nameOf = async (personId: string) =>
  (await db().select({ name: staffMember.fullName }).from(staffMember).where(eq(staffMember.id, personId)))[0]?.name ??
  null;

/** Who a class names on a day: its class teacher, and whoever acts for them; null for a removed or unknown class. */
export async function classTeachers(divisionId: string, day: string) {
  const [d] = await db()
    .select({ classTeacher: division.classTeacherId })
    .from(division)
    .where(and(eq(division.id, divisionId), isNull(division.removedAt)));
  if (!d) return null;
  const on = await classOfDivision(divisionId, day);
  const [classTeacher, acting] = await Promise.all([
    d.classTeacher ? nameOf(d.classTeacher) : null,
    on?.acting && on.teacher ? nameOf(on.teacher) : null,
  ]);
  return { classTeacher, acting };
}

/** The school year of a class; the caller has asked `classAccess`. */
export async function classYear(divisionId: string, q: Db | Tx = db()) {
  const [y] = await q
    .select({ from: academicYear.startDate, to: academicYear.endDate })
    .from(division)
    .innerJoin(academicYear, eq(academicYear.id, division.academicYearId))
    .where(eq(division.id, divisionId));
  return y!;
}

/**
 * In the class on `day`: Enrolled, or ended from a day not yet past (stage 4, gap 20). An Enrolled row may keep the date
 * of an earlier return, which ends nothing.
 */
export const inClassOn = (day = today()) =>
  or(
    eq(enrolment.status, "enrolled"),
    and(inArray(enrolment.status, ["withdrawn", "completed"]), gte(enrolment.statusEffectiveDate, day)),
  )!;

/** One class and its students of the day by name; the page has already asked `classAccess`. */
export async function classPage(divisionId: string, day = today()) {
  const [d] = await db()
    .select({
      grade: grade.name,
      name: division.name,
      institution: institution.name,
    })
    .from(division)
    .innerJoin(grade, eq(grade.id, division.gradeId))
    .innerJoin(institution, eq(institution.id, division.institutionId))
    .where(and(eq(division.id, divisionId), isNull(division.removedAt)));
  if (!d) return null;
  const [teachers, rows] = await Promise.all([
    classTeachers(divisionId, day),
    db()
      .select({
        enrolmentId: enrolment.id,
        admissionNo: student.admissionNo,
        name: student.fullName,
        father: father.fullName,
        fatherMobile: father.mobile,
        mother: mother.fullName,
        motherMobile: mother.mobile,
        conditions: student.healthConditions,
      })
      .from(enrolment)
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .leftJoin(father, and(eq(father.familyId, student.familyId), eq(father.relation, "father")))
      .leftJoin(mother, and(eq(mother.familyId, student.familyId), eq(mother.relation, "mother")))
      .where(and(eq(enrolment.divisionId, divisionId), inClassOn(day)))
      .orderBy(asc(student.fullName), asc(student.admissionNo)),
  ]);
  const { classTeacher, acting } = teachers!;
  return {
    label: formatClass(d.grade, d.name),
    institution: d.institution,
    classTeacher,
    acting,
    students: rows.map((r) => {
      // gap 13: the father, or the mother when the father has no mobile
      const [parent, mobile] = r.fatherMobile
        ? [r.father, r.fatherMobile]
        : r.motherMobile
          ? [r.mother, r.motherMobile]
          : [r.father ?? r.mother, null];
      return {
        enrolmentId: r.enrolmentId,
        admissionNo: r.admissionNo,
        name: r.name,
        parent,
        mobile,
        note: saysNothing(r.conditions) ? null : r.conditions,
      };
    }),
  };
}
