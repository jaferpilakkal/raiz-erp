import { z } from "zod";

/** Form field names, shared by the form component and the server (one source of truth). */
export const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const id = z.string().uuid("Choose an option");
const text = (max: number, what = "This field") =>
  z
    .string({ error: `${what} is required` })
    .trim()
    .min(1, `${what} is required`)
    .max(max, `${what} is too long`);
const opt = (max: number) =>
  z.preprocess(blank, z.string().trim().max(max, "Too long").optional()).transform((v) => v ?? null);
/** "NIL if none" fields: blank becomes NIL. */
const nil = (max: number) =>
  z.preprocess(blank, z.string().trim().max(max, "Too long").optional()).transform((v) => v ?? "NIL");
const yesNo = z
  .enum(["yes", "no"])
  .default("no")
  .transform((v) => v === "yes");

/**
 * A UAE mobile typed without its country code, which the form offers in a picker (owner, 23 Nov 2026): 9 digits from
 * 5, after spaces, dashes, brackets, a leading 0 or a pasted +971 are dropped. Stored with the code: "+971500000000".
 * shortcut: +971 is the only code, so the picker is not submitted and this adds it; read the picker here once a
 * second country is offered.
 */
const phoneText = "Enter the UAE mobile number, like 50 000 0000";
/** The typed number as the server reads it: spaces, dashes, brackets, a pasted code and a leading 0 dropped. */
export const phoneDigits = (v: string) =>
  v
    .replace(/[\s\-().]/g, "")
    .replace(/^(?:\+|00)971/, "")
    .replace(/^0/, "");
export const phone = z
  .string()
  .transform(phoneDigits)
  .pipe(z.string().regex(/^5\d{8}$/, phoneText))
  .transform((d) => `+971${d}`);
const optPhone = z.preprocess(blank, phone.optional()).transform((v) => v ?? null);

/** A calendar date Postgres can store: z.iso.date alone accepts year 0000, which the database refuses. */
export const day = z.iso.date("Enter a valid date").refine((d) => d >= "0001-01-01", "Enter a valid date");

/** 15 digits starting 784, typed with or without dashes/spaces (a phone's number pad has no dash); stored dashed. */
export const emiratesId = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^784\d{12}$/, "Enter the 15-digit Emirates ID, starting 784"))
  .transform((d) => `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7, 14)}-${d.slice(14)}`);

export const email = z
  .preprocess(blank, z.email("Enter a valid email").max(200).optional())
  .transform((v) => v ?? null);

/** A year by its name ("2027-2028"), each institution's own of that name; anything else is as if none was given. */
export const yearName = z
  .string()
  .regex(/^\d{4}-\d{4}$/)
  .optional()
  .catch(undefined);

/** The form's fields, one rule each; the review screen's lock-switch sections pick from these (M4). */
export const applicationFields = z.object({
  year: yearName, // asked only while the institution has two open; which are open is the workflow's check
  institutionId: id,
  programId: id,
  gradeId: id,
  admissionType: z.enum(["new", "re_registration"], { error: "Choose new admission or re-registration" }),
  claimedAdmissionNo: opt(40),
  siblingClaimed: yesNo,
  siblingClaimText: opt(300),

  studentName: text(120, "Student name"),
  dob: day.refine((d) => d <= new Date().toISOString().slice(0, 10) && d >= "2000-01-01", {
    message: "Enter the student's date of birth",
  }),
  gender: z.enum(["girl", "boy"], { error: "Choose a gender" }),
  nationalityState: text(120, "Nationality & state"),
  emiratesId: z.preprocess(blank, emiratesId.optional()).transform((v) => v ?? null),
  emiratesIdValidTo: z.preprocess(blank, day.optional()).transform((v) => v ?? null),
  email: z.email("Enter a valid email").max(200),
  mobile: phone,
  whatsappSame: z.preprocess((v) => v === "on", z.boolean()),
  whatsapp: optPhone,

  fatherName: opt(120),
  fatherProfession: opt(120),
  fatherMobile: optPhone,
  fatherWhatsappSame: z.preprocess((v) => v === "on", z.boolean()),
  fatherWhatsapp: optPhone,
  fatherEmail: email,
  motherName: opt(120),
  motherProfession: opt(120),
  motherMobile: optPhone,
  motherWhatsappSame: z.preprocess((v) => v === "on", z.boolean()),
  motherWhatsapp: optPhone,
  motherEmail: email,

  previousSchool: nil(200),
  completedClass: nil(100),
  schoolCountry: opt(100),
  curriculum: opt(100),
  medicalInfo: nil(2000),

  areaId: id,
  villaDetails: text(300, "Villa details"),
  transportOptIn: yesNo,
  pickupPoint: opt(300),
});

/** "Same as mobile" (student, father, mother; owner, 7 Dec 2026): ticked, the WhatsApp box's text is ignored, so it cannot fail validation. */
const SAME = [
  ["whatsappSame", "whatsapp"],
  ["fatherWhatsappSame", "fatherWhatsapp"],
  ["motherWhatsappSame", "motherWhatsapp"],
] as const;
const sameAsMobile = (v: unknown) => {
  if (!v || typeof v !== "object") return v;
  const o: Record<string, unknown> = { ...v };
  for (const [tick, box] of SAME) if (o[tick] === "on") o[box] = "";
  return o;
};

export const applicationInput = z
  .preprocess(sameAsMobile, applicationFields)
  .superRefine((d, ctx) => {
    const add = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (d.emiratesId && !d.emiratesIdValidTo) add("emiratesIdValidTo", "Enter the Emirates ID valid to date");
    if (d.siblingClaimed && !d.siblingClaimText)
      add("siblingClaimText", "Enter the elder sibling's name, grade and institution");
    if (!d.fatherName && !d.motherName) add("fatherName", "Enter the father or mother's name");
  })
  .transform((d) => {
    const { whatsappSame, fatherWhatsappSame, motherWhatsappSame, ...rest } = d;
    return {
      ...rest,
      whatsapp: whatsappSame ? d.mobile : d.whatsapp,
      fatherWhatsapp: fatherWhatsappSame ? d.fatherMobile : d.fatherWhatsapp,
      motherWhatsapp: motherWhatsappSame ? d.motherMobile : d.motherWhatsapp,
      claimedAdmissionNo: d.admissionType === "re_registration" ? d.claimedAdmissionNo : null,
      siblingClaimText: d.siblingClaimed ? d.siblingClaimText : null,
      pickupPoint: d.transportOptIn ? (d.pickupPoint ?? d.villaDetails) : null,
    };
  });

export type ApplicationInput = z.output<typeof applicationInput>;
