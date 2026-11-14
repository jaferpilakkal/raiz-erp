import { z } from "zod";
import { admissionNo } from "@/lib/applications/admission-no";
import { applicationFields as f, blank } from "./application";

const version = z.coerce.number().int().positive();
const text = (what: string) =>
  z.string({ error: what }).trim().min(1, what).max(1000, "Keep it under 1,000 characters");

/** Officer confirms (screen 5): program · grade, type, admission number, admission date. */
export const confirmInput = z.object({
  version,
  gradeId: z.uuid("Choose a grade"),
  admissionType: z.enum(["new", "re_registration"], { error: "Choose the admission type" }),
  admissionNo,
  admissionDate: z.iso.date("Enter the admission date"),
});
export type ConfirmInput = z.output<typeof confirmInput>;

/** The four locked sections of the form; each saves only its own fields, with the rules the parent's form used. */
export const sectionInputs = {
  student: f
    .pick({
      studentName: true,
      dob: true,
      gender: true,
      nationalityState: true,
      emiratesId: true,
      emiratesIdValidTo: true,
      email: true,
      mobile: true,
      whatsapp: true,
    })
    .extend({ version })
    .superRefine((d, ctx) => {
      if (d.emiratesId && !d.emiratesIdValidTo)
        ctx.addIssue({ code: "custom", path: ["emiratesIdValidTo"], message: "Enter the Emirates ID valid to date" });
    }),
  father: f
    .pick({ fatherName: true, fatherProfession: true, fatherMobile: true, fatherWhatsapp: true, fatherEmail: true })
    .extend({ version }),
  mother: f
    .pick({ motherName: true, motherProfession: true, motherMobile: true, motherWhatsapp: true, motherEmail: true })
    .extend({ version }),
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
    .transform((d) => ({ ...d, pickupPoint: d.transportOptIn ? (d.pickupPoint ?? d.villaDetails) : null })),
};
export type Section = keyof typeof sectionInputs;

export const noteInput = z.object({ note: text("Write what is missing") });
export const reasonInput = z.object({ reason: text("Write the reason") });
export const noInput = z.object({});

export const verdictInput = z.object({
  verdict: z.enum(["verified", "not_eligible"], { error: "Choose Verified or Not eligible" }),
  siblingAdmissionNo: z.preprocess(blank, admissionNo.optional()).transform((v) => v ?? null),
});

export const siblingQuery = z
  .string()
  .trim()
  .min(2, "Type at least two letters of a name, or an admission number")
  .max(80);
