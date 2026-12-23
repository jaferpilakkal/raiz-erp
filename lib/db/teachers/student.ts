// A student as the class teacher sees one (T7), and the remarks about them. The columns are named one by one: nothing of
// fees, payments, documents, identity numbers or the office's notes is read. The page checks the reader.
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db, type Db, type Tx } from "@/lib/db/client";
import { busLine } from "@/lib/db/transport/places";
import {
  area,
  division,
  enrolment,
  family,
  grade,
  guardian,
  student,
  studentRemark,
  userProfile,
} from "@/lib/db/schema";

/** A child of this division who is enrolled in it; null for every other enrolment. */
export async function classStudent(divisionId: string, enrolmentId: string, q: Db | Tx = db()) {
  const [r] = await q
    .select({
      studentId: student.id,
      institutionId: enrolment.institutionId,
      admissionNo: student.admissionNo,
      name: student.fullName,
      gender: student.gender,
      dob: student.dob,
      gradeName: grade.name,
      divisionName: division.name,
      nationality: student.nationalityState,
      hasPhoto: sql<boolean>`${student.photoPath} is not null`,
      email: family.loginEmail,
      previousSchool: student.previousSchool,
      completedClass: student.completedClass,
      transport: enrolment.transportOptIn,
      transportUntil: enrolment.transportUntil,
      areaName: area.name,
      villaDetails: family.villaDetails,
      conditions: student.healthConditions,
      allergies: student.healthAllergies,
      medication: student.healthMedication,
      notes: student.healthNotes,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(family, eq(family.id, student.familyId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .innerJoin(division, eq(division.id, enrolment.divisionId))
    .leftJoin(area, eq(area.id, enrolment.areaId))
    .where(and(eq(enrolment.id, enrolmentId), eq(enrolment.divisionId, divisionId), eq(enrolment.status, "enrolled")));
  if (!r) return null;
  const { transportUntil, ...rest } = r;
  const parents = await q
    .select({ relation: guardian.relation, name: guardian.fullName, mobile: guardian.mobile })
    .from(guardian)
    .innerJoin(student, eq(student.familyId, guardian.familyId))
    .where(eq(student.id, r.studentId));
  const parent = (relation: "father" | "mother") => {
    const g = parents.find((p) => p.relation === relation);
    return g ? { name: g.name, mobile: g.mobile } : null;
  };
  const rides = { id: enrolmentId, uses: r.transport, until: transportUntil, status: "enrolled" as const };
  return { ...rest, bus: await busLine(rides, q), father: parent("father"), mother: parent("mother") };
}

/** The divisions a student is enrolled in now at an institution. */
export const presentClasses = async (studentId: string, institutionId: string) =>
  (
    await db()
      .select({ id: enrolment.divisionId })
      .from(enrolment)
      .where(
        and(
          eq(enrolment.studentId, studentId),
          eq(enrolment.institutionId, institutionId),
          eq(enrolment.status, "enrolled"),
          isNotNull(enrolment.divisionId),
        ),
      )
  ).map((r) => r.id!);

const ofEnrolment = eq(enrolment.id, studentRemark.enrolmentId);

/** Every remark not removed about a student at one institution, over all their years there, the newest first. */
export const studentRemarksOf = (studentId: string, institutionId: string, q: Db | Tx = db()) =>
  q
    .select({
      id: studentRemark.id,
      kind: studentRemark.kind,
      text: studentRemark.text,
      path: studentRemark.path,
      fileName: studentRemark.fileName,
      addedAt: studentRemark.addedAt,
      addedBy: userProfile.fullName,
    })
    .from(studentRemark)
    .innerJoin(enrolment, ofEnrolment)
    .leftJoin(userProfile, eq(userProfile.userId, studentRemark.addedBy))
    .where(
      and(
        eq(enrolment.studentId, studentId),
        eq(studentRemark.institutionId, institutionId),
        isNull(studentRemark.removedAt),
      ),
    )
    .orderBy(desc(studentRemark.addedAt), desc(studentRemark.id));

/** A remark's file, with whom it is about; null for an unknown or a removed one. */
export async function studentRemarkFile(id: string) {
  const [r] = await db()
    .select({ path: studentRemark.path, institutionId: studentRemark.institutionId, studentId: enrolment.studentId })
    .from(studentRemark)
    .innerJoin(enrolment, ofEnrolment)
    .where(and(eq(studentRemark.id, id), isNull(studentRemark.removedAt)));
  return r ?? null;
}
