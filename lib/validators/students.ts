import { z } from "zod";
import type { StudentFilters } from "@/lib/db/students";
import { applicationFields as f, blank, day, yearName } from "./application";
import { recordStudent, sectionInputs } from "./review";

const version = z.coerce.number().int().positive().max(2_147_483_647); // the column is an int4

const healthText = (max: number) =>
  z
    .preprocess(
      blank,
      z
        .string()
        .trim()
        .max(max, `Keep it under ${max.toLocaleString("en")} characters`)
        .optional(),
    )
    .transform((v) => v ?? null);
/** Conditions takes any answer the form does; the rest are short, so the letter's one medical row stays on a page. */
export const HEALTH_MAX = { healthConditions: 2000, healthAllergies: 500, healthMedication: 500, healthNotes: 500 };

/** Why Health is read only once the child has left (T12): said by the save and by the unlock. */
export const HEALTH_LEFT = "This child has left Raiz, so their health details are read only.";

/** Said by every save and unlock of an office that no longer holds the child (`officeHolds`). */
export const HELD_ELSEWHERE =
  "This child is at another institution now and nothing is owed here, so that office changes these details.";
/** The same for what is the family's: the parents, the home and the email. */
export const FAMILY_ELSEWHERE =
  "The parents, the home and the email are the family's, and the office where a child of theirs is now changes them.";

/**
 * Change status (screen 12): the new status, effective date and reason (required for Withdrawn, requirements §4.10).
 * Approved is a withdrawn child coming back in the same year (C3), its date the day of return.
 */
export const changeStatusInput = z
  .strictObject({
    id: z.uuid(),
    version,
    status: z.enum(["completed", "withdrawn", "approved"], { error: "Choose the new status" }),
    effectiveDate: day,
    reason: z
      .preprocess(blank, z.string().trim().max(1000, "Keep it under 1,000 characters").optional())
      .transform((v) => v ?? null),
  })
  .refine((d) => d.status !== "withdrawn" || d.reason, {
    path: ["reason"],
    message: "Write the reason for the withdrawal",
  });
export type ChangeStatusInput = z.output<typeof changeStatusInput>;

/**
 * The student record (screen 12): screen 5's sections, with the same rules, on the person. Transport is not here: it
 * would change a frozen fee plan, and the officer changes the transport line on the Fees tab (requirements §5).
 */
export const recordInputs = {
  // `familyVersion`: what is the family's is saved from any child's page, so the student's version cannot guard it.
  // `familyId` with it: a child can change family, and two families can be at one version
  student: recordStudent,
  father: sectionInputs.father.extend({ familyId: z.uuid(), familyVersion: version }),
  mother: sectionInputs.mother.extend({ familyId: z.uuid(), familyVersion: version }),
  school: f
    .pick({
      previousSchool: true,
      completedClass: true,
      schoolCountry: true,
      curriculum: true,
      areaId: true,
      villaDetails: true,
      pickupPoint: true,
    })
    .extend({ version, familyId: z.uuid(), familyVersion: version })
    .partial({ areaId: true }) // not shown for a child with the bus; the save asks for it from one without
    .strict(),
  health: z.strictObject({
    version,
    healthConditions: healthText(HEALTH_MAX.healthConditions),
    healthAllergies: healthText(HEALTH_MAX.healthAllergies),
    healthMedication: healthText(HEALTH_MAX.healthMedication),
    healthNotes: healthText(HEALTH_MAX.healthNotes),
  }),
};
export type RecordSection = keyof typeof recordInputs;
export type RecordSave = { [K in RecordSection]: z.output<(typeof recordInputs)[K]> };

/** The Division section of the record (ADR-022): the division picked and the enrolment's version. */
export const moveDivisionInput = z.strictObject({ divisionId: z.uuid("Choose a division"), version });
export type MoveDivisionInput = z.output<typeof moveDivisionInput>;

const filterSchema = z.object({
  year: yearName,
  institution: z.uuid().optional().catch(undefined),
  // screen 12's one "Grade · division" select: "grade:<id>" or "division:<id>"
  class: z
    .string()
    .regex(/^(grade|division):[^:]+$/)
    .optional()
    .catch(undefined),
  status: z.enum(["approved", "enrolled", "completed", "withdrawn", "all"]).optional().catch(undefined),
  q: z.string().trim().max(80).optional().catch(undefined),
});

/**
 * Screen 12's query string → filters (the year falls back to the current one). Anything unrecognised is ignored. No
 * status (or an unknown one) is Enrolled; `all` is every status (the owner, 9 Dec 2026). A search looks in every
 * status, whichever is chosen (the owner, 12 Dec 2026).
 */
export function parseStudentFilters(
  sp: Record<string, string | string[] | undefined>,
): Partial<StudentFilters> & { year?: string } {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]);
  const p = filterSchema.parse(Object.fromEntries(Object.keys(filterSchema.shape).map((k) => [k, one(k)])));
  const [kind, raw] = p.class?.split(":") ?? [];
  const id = z.uuid().safeParse(raw).success ? raw : undefined; // the regex alone lets "000…" reach Postgres
  const f = {
    year: p.year,
    institutionId: p.institution,
    gradeId: kind === "grade" ? id : undefined,
    divisionId: kind === "division" ? id : undefined,
    status: p.q || p.status === "all" ? undefined : (p.status ?? "enrolled"),
    q: p.q || undefined,
  };
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));
}
