import { z } from "zod";
import { admissionNoFormat, creditNoteFormat, receiptNoFormat } from "@/lib/applications/admission-no";
import { EVERY_MONTH } from "@/lib/fees/terms";
import { phoneDigits } from "./application";

/**
 * FormData → nested object: field "amount.<feeTypeId>.<gradeId>" becomes { amount: { [feeTypeId]: { [gradeId]: v } } }.
 * Null-prototype objects and a key blocklist keep client-chosen field names from reaching Object.prototype.
 */
export function formToObject(form: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null);
  if (!(form instanceof FormData)) return out; // a crafted call: the schema then refuses it, no TypeError
  for (const [key, raw] of form) {
    if (typeof raw !== "string" || key.startsWith("$")) continue; // "$ACTION_*" fields are Next.js internals
    const value = raw.replaceAll("\u0000", ""); // Postgres text cannot hold NUL
    const path = key.split(".");
    if (path.some((p) => p === "__proto__" || p === "constructor" || p === "prototype")) continue;
    let node: unknown = out;
    for (const p of path.slice(0, -1)) {
      if (typeof node !== "object" || node === null) break;
      node = (node as Record<string, unknown>)[p] ??= Object.create(null);
    }
    // "version" and "version.x" in one crafted form: the clash is dropped (the schema refuses the rest), no TypeError
    if (typeof node === "object" && node !== null) (node as Record<string, unknown>)[path.at(-1)!] = value;
  }
  return out;
}

const id = z.string().uuid();
const blank = (v: unknown) => (v === "" || v === undefined ? null : v);
/** One half of a place on the map, in degrees; blank is nothing. */
const degrees = (limit: number, words: string) =>
  z
    .preprocess(
      (v) => (typeof v === "string" ? v.trim() || null : (v ?? null)),
      z.coerce.number({ error: words }).min(-limit, words).max(limit, words).nullable(),
    )
    .default(null);
/** Whole dirhams: digits only, so "6,500", "6500.5" and "-1" are refused. Numbers from code are checked the same way. */
const amount = z.preprocess(
  (v) => (typeof v === "number" ? String(v) : blank(v)),
  z
    .string()
    .regex(/^\d{1,7}$/, "Whole dirhams only")
    .transform(Number)
    .nullable(),
);
const name = z.string().trim().min(1).max(120);
const optName = z.preprocess(blank, z.string().trim().max(120).nullable()).default(null);
const optText = z.preprocess(blank, z.string().trim().max(300).nullable()).default(null);
/** Checkbox group: { [id]: "on" } from a form, or an id list from code. */
const ids = z.union([z.record(id, z.literal("on")).transform((r) => Object.keys(r)), z.array(id)]).default([]);

const tick = z.union([z.boolean(), z.enum(["", "on"]).transform((v) => v === "on")]);
/**
 * "In use" boxes by id: each posts "" from a hidden field and "on" over it when ticked, so a row the form did not show
 * is left as it is.
 */
const inUse = z.record(id, tick).default({});

export const feeTableInput = z.object({
  institutionId: id,
  academicYearId: id,
  tuition: z
    .record(id, z.object({ annualNew: amount, annualRereg: amount }))
    .refine((r) => Object.values(r).every((t) => (t.annualNew === null) === (t.annualRereg === null)), {
      message: "Enter both tuition figures for a grade, or neither",
    })
    .default({}),
  amount: z.record(id, z.record(id, amount)).default({}),
});
export type FeeTableInput = z.input<typeof feeTableInput>;

const months = z.coerce.number().int().min(1, "Tick at least one month").max(EVERY_MONTH);
const term = z.coerce.number().pipe(z.union([z.literal(1), z.literal(2), z.literal(3)]));

/**
 * Screen 11's Fee types behind the switch (owner, 7 Dec 2026, ADR-038): each fee type's months (monthly) or term
 * (one-time), and at most one new fee type with its months or term, the grades it applies to and one amount.
 */
export const feeTypesInput = z
  .object({
    institutionId: id,
    academicYearId: id,
    timing: z
      .record(
        id,
        z.object({
          months: z.preprocess(blank, months.nullable()).default(null),
          term: z.preprocess(blank, term.nullable()).default(null),
        }),
      )
      .default({}),
    on: inUse,
    name: optName,
    chargeBasis: z.enum(["one_time", "monthly"]).default("one_time"),
    appliesTo: z.enum(["all_in_grade", "selected"]).default("all_in_grade"),
    months: z.preprocess(blank, months.nullable()).default(null),
    term: z.preprocess(blank, term.nullable()).default(null),
    gradeScope: z.enum(["all", "chosen"]).default("all"),
    grades: ids,
    amount: amount.default(null),
  })
  .superRefine((d, ctx) => {
    if (!d.name) {
      if (d.amount !== null) ctx.addIssue({ code: "custom", path: ["name"], message: "Name the new fee type" });
      return;
    }
    if (d.amount === null)
      ctx.addIssue({ code: "custom", path: ["amount"], message: "Enter the amount of the new fee type" });
    if (d.gradeScope === "chosen" && !d.grades.length)
      ctx.addIssue({ code: "custom", path: ["grades"], message: "Tick the grades the new fee type applies to" });
  })
  .transform(
    ({ institutionId, academicYearId, timing, on, name, chargeBasis, appliesTo, gradeScope, grades, ...d }) => ({
      institutionId,
      academicYearId,
      timing,
      on,
      add: name
        ? {
            name,
            chargeBasis,
            appliesTo,
            monthMask: chargeBasis === "monthly" ? (d.months ?? EVERY_MONTH) : EVERY_MONTH,
            term: chargeBasis === "one_time" ? (d.term ?? 1) : null,
            grades: gradeScope === "all" ? ("all" as const) : grades,
            amount: d.amount!,
          }
        : null,
    }),
  );
export type FeeTypesInput = z.output<typeof feeTypesInput>; // the workflow takes it parsed: the schema transforms

export const transportInput = z.object({
  institutionId: id,
  academicYearId: id,
  monthly: z.record(id, amount).default({}),
  newArea: z.object({ name: optName, monthly: amount.default(null) }).default({ name: null, monthly: null }),
});
export type TransportInput = z.input<typeof transportInput>;

const firstNumber = z.coerce
  .number({ error: "Enter the first number" })
  .int("The first number is a whole number")
  .min(1, "The first number is at least 1")
  .max(999999, "The first number is at most 999999");

/** The number parents call: a UAE mobile or a landline with its area code, typed without +971, stored with it. */
const schoolPhone = z
  .preprocess(
    (v) => (typeof v === "string" ? phoneDigits(v) || null : (v ?? null)),
    z
      .string()
      .regex(/^(5\d{8}|[2-46-9]\d{7})$/, "Enter the UAE phone number, like 50 000 0000 or 2 000 0000")
      .transform((d) => `+971${d}`)
      .nullable(),
  )
  .default(null);

export const institutionInput = z
  .object({
    id: id.optional(),
    name,
    shortCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2,6}$/, "Short code: 2–6 letters"),
    tradeLicenceNo: optText,
    address: optText,
    phone: schoolPhone,
    admissionNoFormat,
    admissionNoStart: firstNumber,
    mapLat: degrees(90, "Latitude is a number from -90 to 90"),
    mapLng: degrees(180, "Longitude is a number from -180 to 180"),
    /** Switched on or off; absent (a new institution, which starts off) changes nothing. */
    inUse: tick.optional(),
  })
  .refine((i) => (i.mapLat === null) === (i.mapLng === null), {
    path: ["mapLat"],
    message: "Enter both the latitude and the longitude, or neither",
  });
export type InstitutionInput = z.input<typeof institutionInput>;

/** ISO 13616 check digits: the first four characters moved to the end, letters as 10…35, the whole mod 97 is 1. */
const ibanChecks = (iban: string) =>
  [...(iban.slice(4) + iban.slice(0, 4))].reduce((r, c) => Number(`${r}${parseInt(c, 36)}`) % 97, 0) === 1;
/** A UAE IBAN, typed with or without its spaces and stored without. */
export const uaeIban = z
  .string({ error: "IBAN is required" })
  .transform((v) => v.replace(/\s+/g, "").toUpperCase())
  .pipe(
    z
      .string()
      .regex(/^AE\d{21}$/, "The IBAN is AE and 21 digits")
      .refine(ibanChecks, "The IBAN's check digits do not match: look for a mistyped digit"),
  );
/** Typed with spaces, stored without; blank is nothing. */
const compact = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, "").toUpperCase() || null : (v ?? null));

/**
 * Screen 10's Receipts box (F7, plan M10 decision 5). The first numbers are those of the year shown, posted with it; an
 * institution with no year yet has none.
 */
export const receiptSettingsInput = z.object({
  institutionId: id,
  trn: z
    .preprocess(
      compact,
      z
        .string()
        .regex(/^\d{15}$/, "The TRN is 15 digits")
        .nullable(),
    )
    .default(null),
  receiptNoFormat,
  creditNoteFormat,
  year: z.object({ id, receiptStart: firstNumber, creditNoteStart: firstNumber }).optional(),
  bankName: optText,
  bankAccountName: optText,
  bankAccountNo: optText,
  iban: z.preprocess(compact, uaeIban.nullable()).default(null),
});
export type ReceiptSettingsInput = z.input<typeof receiptSettingsInput>;

const sequence = z.coerce.number().int().min(1).max(99);
/** One institution's programs, each with its grades in order (screen 10). */
export const programsInput = z.object({
  institutionId: id,
  name: z.record(id, name).default({}),
  grade: z.record(id, name).default({}),
  sequence: z.record(id, sequence).default({}),
  /** "+ Grade", by program. */
  newGrade: z
    .record(id, z.object({ name: optName, sequence: z.preprocess(blank, sequence.nullable()).default(null) }))
    .default({}),
  newProgram: z.object({ name: optName }).default({ name: null }),
  programOn: inUse,
  gradeOn: inUse,
});
export type ProgramsInput = z.input<typeof programsInput>;

/** One institution's next grades (screen 10): per grade a grade's id, "leaves", or "" for not set. */
export const nextGradeInput = z.object({
  institutionId: id,
  next: z.record(id, z.union([z.literal(""), z.literal("leaves"), id])).default({}),
});
export type NextGradeInput = z.input<typeof nextGradeInput>;

/** One institution's transport areas, by name (screen 10). */
export const areasInput = z.object({ institutionId: id, name: z.record(id, name).default({}), on: inUse });
export type AreasInput = z.input<typeof areasInput>;

const label = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{4}$/, "Label like 2027-2028");
const day = z.iso.date();
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
/** Ticked months as the form sends them, "2027-04,2027-05"; a list that is already read passes as it is. */
const billed = z.preprocess((v) => (typeof v === "string" ? v.split(",").filter(Boolean) : v), z.array(month).max(31));
/** One institution's years (screen 10). Current is worked out from the dates, so it is not sent. */
export const yearsInput = z.object({
  institutionId: id,
  label: z.record(id, label).default({}),
  startDate: z.record(id, day).default({}),
  endDate: z.record(id, day).default({}),
  /** The months it bills and the ones Terms 2 and 3 start in; Term 1 starts in the first. */
  billed: z.record(id, billed).default({}),
  term2: z.record(id, z.preprocess(blank, month.nullable())).default({}),
  term3: z.record(id, z.preprocess(blank, month.nullable())).default({}),
  /** The years ticked open on the parent form. */
  open: z.record(id, z.literal("on")).default({}),
  newYear: z
    .object({
      label: z.preprocess(blank, label.nullable()).default(null),
      startDate: z.preprocess(blank, day.nullable()).default(null),
      endDate: z.preprocess(blank, day.nullable()).default(null),
      billed: billed.default([]),
      term2: z.preprocess(blank, month.nullable()).default(null),
      term3: z.preprocess(blank, month.nullable()).default(null),
      open: z.literal("on").optional(),
    })
    .default({ label: null, startDate: null, endDate: null, billed: [], term2: null, term3: null }),
});
export type YearsInput = z.input<typeof yearsInput>;

/** The roles ticked per institution on the Staff screen; Super Admin is the separate tick, not a grant. */
export const GRANT_ROLES = [
  "institution_admin",
  "admission_officer",
  "academic_coordinator",
  "accountant",
  "hr",
  "teacher",
  "transport_coordinator",
] as const;
export type GrantRole = (typeof GRANT_ROLES)[number];

/** "grants.<institutionId>.<role>" = "on" from the form → one { institutionId, role } per tick. */
const grants = z
  .record(id, z.partialRecord(z.enum(GRANT_ROLES), z.literal("on")))
  .default({})
  .transform((r) =>
    Object.entries(r).flatMap(([institutionId, roles]) =>
      GRANT_ROLES.filter((role) => roles[role] === "on").map((role) => ({ institutionId, role })),
    ),
  );
/** The Super Admin tick: ticked posts "on"; a form that does not show it posts nothing (read with who is saving). */
const superAdmin = z
  .literal("on")
  .optional()
  .transform((v) => v === "on");

export const staffAccessInput = z.object({ userId: id, superAdmin, grants });
export type StaffAccessInput = z.output<typeof staffAccessInput>;

export const staffInviteInput = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(1).max(120),
  superAdmin,
  grants,
});
export type StaffInviteInput = z.output<typeof staffInviteInput>;

/** Class teachers of one centre (requirements §5): every row's name, the ticked rows are active, plus one new name. */
export const staffMembersInput = z.object({
  institutionId: id,
  name: z.record(id, name).default({}),
  active: ids,
  newMember: z.object({ name: optName }).default({ name: null }),
});
export type StaffMembersInput = z.input<typeof staffMembersInput>;

export const copyYearFeesInput = z.object({ institutionId: id });
export type CopyYearFeesInput = z.input<typeof copyYearFeesInput>;

export const copyFeesInput = z
  // the year is the receiving institution's; the source's is its own year of the same name
  .object({ fromInstitutionId: id, toInstitutionId: id, academicYearId: id })
  .refine((c) => c.fromInstitutionId !== c.toInstitutionId, { message: "Pick another institution to copy from" });
export type CopyFeesInput = z.input<typeof copyFeesInput>;
