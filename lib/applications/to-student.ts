import type { application, guardian, student } from "@/lib/db/schema";
import type { Changed } from "./rereg";

type Form = typeof application.$inferSelect;

/** ADR-007: the one mapping from an approved form to the student's own columns. */
export const studentFromForm = (a: Form) => ({
  fullName: a.studentName,
  dob: a.dob,
  gender: a.gender,
  nationalityState: a.nationalityState,
  emiratesId: a.emiratesId,
  emiratesIdValidTo: a.emiratesIdValidTo,
  mobile: a.mobile,
  whatsapp: a.whatsapp,
  photoPath: a.photoPath, // stays under applications/<id>/ until ID cards need it (M8)
  // the documents stay under applications/<id>/ too, so screen 12 never deletes a file (ADR-038)
  emiratesIdDocPath: a.emiratesIdDocPath,
  sponsorEmiratesIdDocPath: a.sponsorEmiratesIdDocPath,
  passportDocPath: a.passportDocPath,
  otherDocPath: a.otherDocPath,
  previousSchool: a.previousSchool,
  completedClass: a.completedClass,
  schoolCountry: a.schoolCountry,
  curriculum: a.curriculum,
  healthConditions: a.medicalInfo, // the form's one answer; the office sorts the rest into the other three (stage 2)
  healthAllergies: a.healthAllergies, // these two are asked only when a child is re-registered
  healthMedication: a.healthMedication,
});

/** A login email as it is stored and compared: trimmed, in small letters. */
export const loginEmail = (email: string) => email.trim().toLowerCase();

/** What the form says of the family, not of the child. */
export const familyFromForm = (a: Form) => ({ loginEmail: loginEmail(a.email), villaDetails: a.villaDetails });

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

/**
 * The other way round (stage 5, Y4): what an answer's form says of the child and the parents without asking, from the
 * record. What the re-registration page shows is sent with it, and the previous school is not asked again.
 */
export const formFromStudent = (s: typeof student.$inferSelect, parents: (typeof guardian.$inferSelect)[]) => ({
  studentId: s.id,
  studentName: s.fullName,
  dob: s.dob,
  gender: s.gender,
  nationalityState: s.nationalityState ?? "", // a pupil from before the system has none; every form has asked it
  claimedAdmissionNo: s.admissionNo,
  admissionNo: s.admissionNo,
  ...Object.fromEntries(
    parents.flatMap((g) => [
      [`${g.relation}Name`, g.fullName],
      [`${g.relation}Profession`, g.profession],
    ]),
  ),
});

/**
 * What an approved answer writes on the record (stage 5, Y4 and Y6): only the sections it changed, as they are, emptied
 * values too, so what the office saved since stays. The new home is not here: it waits for the new year. A file is
 * always a new one.
 */
export function recordFromAnswer(a: Form, changed: readonly string[]) {
  const has = (k: Changed) => changed.includes(k);
  const files = {
    photoPath: a.photoPath,
    emiratesIdDocPath: a.emiratesIdDocPath,
    sponsorEmiratesIdDocPath: a.sponsorEmiratesIdDocPath,
    passportDocPath: a.passportDocPath,
    otherDocPath: a.otherDocPath,
  };
  return {
    student: {
      ...present(files),
      ...(has("contacts") && { mobile: a.mobile, whatsapp: a.whatsapp }),
      ...(has("health") && {
        healthConditions: saysNothing(a.medicalInfo) ? null : a.medicalInfo,
        healthAllergies: a.healthAllergies,
        healthMedication: a.healthMedication,
      }),
      ...(has("emirates_id") && { emiratesId: a.emiratesId, emiratesIdValidTo: a.emiratesIdValidTo }),
    },
    contacts: has("contacts")
      ? {
          // only one the answer changed: the office may have moved the family's login since
          loginEmail: has("email") ? loginEmail(a.email) : undefined,
          // a parent the form does not name was added to the record since, and nobody was asked about them
          ...(a.fatherName && { father: { mobile: a.fatherMobile, whatsapp: a.fatherWhatsapp, email: a.fatherEmail } }),
          ...(a.motherName && { mother: { mobile: a.motherMobile, whatsapp: a.motherWhatsapp, email: a.motherEmail } }),
        }
      : null,
  };
}

/** The year's facts: they belong to the enrolment, not the person (Student ≠ Enrolment). */
export const enrolmentFromForm = (a: Form) => ({
  academicYearId: a.academicYearId,
  institutionId: a.institutionId,
  programId: a.programId,
  gradeId: a.gradeId,
  applicationId: a.id,
  admissionType: a.admissionType,
  admissionDate: a.admissionDate,
  areaId: a.areaId,
  transportOptIn: a.transportOptIn,
  pickupPoint: a.pickupPoint,
});

/** The form asks "NIL if none" and writes NIL for a blank, so these answers say there is nothing to know. */
export const saysNothing = (answer: string | null) => /^(nil|none|no|n[/.-]?a)?\.?$/i.test(answer?.trim() ?? "");

/**
 * A re-registration refreshes the student from the form, but a field the new form leaves blank keeps its stored value.
 * The Emirates ID and its expiry describe one card, so they are kept or replaced together. A medical answer of NIL is
 * a blank too: it never clears the Conditions the office keeps.
 */
export function keepWhereBlank<T extends Record<string, unknown>>(fresh: T, stored: Record<string, unknown>) {
  const out = Object.fromEntries(Object.entries(fresh).map(([k, v]) => [k, v ?? stored[k] ?? null]));
  if ("emiratesId" in fresh && fresh.emiratesId == null)
    out.emiratesIdValidTo = stored.emiratesIdValidTo ?? fresh.emiratesIdValidTo ?? null;
  if (typeof fresh.healthConditions === "string" && saysNothing(fresh.healthConditions))
    out.healthConditions = stored.healthConditions ?? fresh.healthConditions;
  return out as T;
}

/** Only the values a form gives: an upsert with these keeps what a blank would otherwise clear. */
export const present = <T extends Record<string, unknown>>(row: T) =>
  Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null && v !== undefined)) as Partial<T>;
