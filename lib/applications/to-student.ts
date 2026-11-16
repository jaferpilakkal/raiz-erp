import type { application } from "@/lib/db/schema";

type Form = typeof application.$inferSelect;

/** ADR-007: the one mapping from an approved form to the student's own columns. */
export const studentFromForm = (a: Form) => ({
  fullName: a.studentName,
  dob: a.dob,
  gender: a.gender,
  nationalityState: a.nationalityState,
  emiratesId: a.emiratesId,
  emiratesIdValidTo: a.emiratesIdValidTo,
  email: a.email,
  mobile: a.mobile,
  whatsapp: a.whatsapp,
  photoPath: a.photoPath, // stays under applications/<id>/ until ID cards need it (M8)
  previousSchool: a.previousSchool,
  completedClass: a.completedClass,
  schoolCountry: a.schoolCountry,
  curriculum: a.curriculum,
  medicalInfo: a.medicalInfo,
  areaId: a.areaId,
  villaDetails: a.villaDetails,
});

/** Father and mother, each only when the form names them. */
export const guardiansFromForm = (a: Form) =>
  (["father", "mother"] as const).flatMap((r) => {
    const fullName = a[`${r}Name`];
    return fullName
      ? [
          {
            relation: r,
            fullName,
            profession: a[`${r}Profession`],
            mobile: a[`${r}Mobile`],
            whatsapp: a[`${r}Whatsapp`],
            email: a[`${r}Email`],
          },
        ]
      : [];
  });

/** The year's facts: they belong to the enrolment, not the person (Student ≠ Enrolment). */
export const enrolmentFromForm = (a: Form) => ({
  academicYearId: a.academicYearId,
  institutionId: a.institutionId,
  programId: a.programId,
  gradeId: a.gradeId,
  applicationId: a.id,
  admissionType: a.admissionType,
  admissionDate: a.admissionDate,
  transportOptIn: a.transportOptIn,
  pickupPoint: a.pickupPoint,
});
