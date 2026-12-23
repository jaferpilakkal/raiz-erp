import { z } from "zod";
import { admissionNo } from "@/lib/applications/admission-no";
import { applicationFields as f, blank, day } from "./application";
import { documentsSave } from "./documents";

// Every schema here is strict: an unexpected key is refused, never written (standards §1.4).
const version = z.coerce.number().int().positive().max(2_147_483_647); // the column is an int4
const text = (what: string) =>
  z.string({ error: what }).trim().min(1, what).max(1000, "Keep it under 1,000 characters");

/** Officer confirms (screen 5): program · grade, type, admission number, admission date. */
export const confirmInput = z.strictObject({
  version,
  gradeId: z.uuid("Choose a grade"),
  admissionType: z.enum(["new", "re_registration"], { error: "Choose the admission type" }),
  admissionNo,
  admissionDate: day,
});
export type ConfirmInput = z.output<typeof confirmInput>;

/**
 * The same record after approval (ADR-023): grade, type and date; the admission number is for life, so it is not here.
 * A grade or type change saves only with "I have checked the new fees" ticked and `fees`, the plan the officer was shown.
 */
export const correctInput = z
  .strictObject({
    version,
    gradeId: z.uuid("Choose a grade"),
    admissionType: z.enum(["new", "re_registration"], { error: "Choose the admission type" }),
    admissionDate: day,
    checked: z.literal("on").optional(),
    fees: z.string().min(1).max(8000).optional(),
    /** Asked for with the new fees once payments have started, as F2 does. */
    reason: z.string().trim().max(300, "Keep the reason under 300 characters").optional(),
  })
  .transform(({ checked, fees, ...d }) => ({ ...d, seen: checked === "on" && fees ? fees : null }));
export type CorrectInput = z.output<typeof correctInput>;

/** The form's photo behind the switch (screen 5): a chosen file; processPhoto checks its bytes after authorize. */
export const photoInput = z.strictObject({
  version,
  photo: z.instanceof(File, { error: "Choose a photo" }).refine((f) => f.size > 0, "Choose a photo"),
});

/** The form's documents behind the switch (screen 5): the staged files' tokens; the workflow joins and stores them. */
export const documentsInput = z.strictObject({ version, doc: documentsSave });

/** Screen 5's Student section; screen 12's is the same without the Email, which is the family's (stage 4, task 3.2). */
const studentPick = {
  studentName: true,
  dob: true,
  gender: true,
  nationalityState: true,
  emiratesId: true,
  emiratesIdValidTo: true,
  mobile: true,
  whatsapp: true,
} as const;
const emiratesDates = (d: { emiratesId?: string | null; emiratesIdValidTo?: string | null }, ctx: z.RefinementCtx) => {
  if (d.emiratesId && !d.emiratesIdValidTo)
    ctx.addIssue({ code: "custom", path: ["emiratesIdValidTo"], message: "Enter the Emirates ID valid to date" });
};
export const recordStudent = f.pick(studentPick).extend({ version }).strict().superRefine(emiratesDates);

/** The four locked sections of the form; each saves only its own fields, with the rules the parent's form used. */
export const sectionInputs = {
  student: f
    .pick({ ...studentPick, email: true })
    .extend({ version })
    .strict()
    .superRefine(emiratesDates),
  father: f
    .pick({ fatherName: true, fatherProfession: true, fatherMobile: true, fatherWhatsapp: true, fatherEmail: true })
    .extend({ version })
    .strict(),
  mother: f
    .pick({ motherName: true, motherProfession: true, motherMobile: true, motherWhatsapp: true, motherEmail: true })
    .extend({ version })
    .strict(),
  school: f
    .pick({
      previousSchool: true,
      completedClass: true,
      schoolCountry: true,
      curriculum: true,
      medicalInfo: true,
      areaId: true,
      villaDetails: true,
      transportOptIn: true,
      pickupPoint: true,
    })
    .extend({ version })
    .strict()
    .transform((d) => ({ ...d, pickupPoint: d.transportOptIn ? (d.pickupPoint ?? d.villaDetails) : null })),
};
export type Section = keyof typeof sectionInputs;

export const noteInput = z.strictObject({ note: text("Write what is missing") });
export const reasonInput = z.strictObject({ reason: text("Write the reason") });
export const noInput = z.strictObject({});

export const verdictInput = z.strictObject({
  verdict: z.enum(["verified", "not_eligible"], { error: "Choose Verified or Not eligible" }),
  siblingAdmissionNo: z.preprocess(blank, admissionNo.optional()).transform((v) => v ?? null),
});

export const siblingQuery = z
  .string()
  .trim()
  .min(2, "Type at least two letters of a name, or an admission number")
  .max(80)
  .refine((q) => !q.includes("\u0000"), "Type a name or an admission number");
