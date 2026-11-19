import { z } from "zod";
import { admissionNoFormat } from "@/lib/applications/admission-no";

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

export const newFeeTypeInput = z.object({
  institutionId: id,
  academicYearId: id,
  name,
  chargeBasis: z.enum(["one_time", "monthly"]),
  appliesTo: z.enum(["all_in_grade", "selected"]),
});
export type NewFeeTypeInput = z.input<typeof newFeeTypeInput>;

export const transportInput = z.object({
  institutionId: id,
  academicYearId: id,
  monthly: z.record(id, amount).default({}),
  newArea: z.object({ name: optName, monthly: amount.default(null) }).default({ name: null, monthly: null }),
});
export type TransportInput = z.input<typeof transportInput>;

export const institutionInput = z.object({
  id: id.optional(),
  name,
  shortCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,6}$/, "Short code: 2–6 letters"),
  tradeLicenceNo: optText,
  address: optText,
  admissionNoFormat,
  admissionNoStart: z.coerce
    .number({ error: "Enter the first number" })
    .int("The first number is a whole number")
    .min(1, "The first number is at least 1")
    .max(999999, "The first number is at most 999999"),
  programs: ids,
});
export type InstitutionInput = z.input<typeof institutionInput>;

export const programsInput = z.object({
  name: z.record(id, name).default({}),
  runBy: z.record(id, ids).default({}),
  newProgram: z.object({ name: optName, runBy: ids }).default({ name: null, runBy: [] }),
});
export type ProgramsInput = z.input<typeof programsInput>;

const sequence = z.coerce.number().int().min(1).max(99);
export const gradesInput = z.object({
  programId: id,
  name: z.record(id, name).default({}),
  sequence: z.record(id, sequence).default({}),
  newGrade: z
    .object({ name: optName, sequence: z.preprocess(blank, sequence.nullable()).default(null) })
    .default({ name: null, sequence: null }),
});
export type GradesInput = z.input<typeof gradesInput>;

const label = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{4}$/, "Label like 2027-2028");
const day = z.iso.date();
export const yearsInput = z.object({
  label: z.record(id, label).default({}),
  startDate: z.record(id, day).default({}),
  endDate: z.record(id, day).default({}),
  current: id.optional(),
  newYear: z
    .object({
      label: z.preprocess(blank, label.nullable()).default(null),
      startDate: z.preprocess(blank, day.nullable()).default(null),
      endDate: z.preprocess(blank, day.nullable()).default(null),
    })
    .default({ label: null, startDate: null, endDate: null }),
});
export type YearsInput = z.input<typeof yearsInput>;

export const staffAccessInput = z.object({
  userId: id,
  role: z.enum(["super_admin", "admission_officer", "academic_coordinator"]),
  institutions: ids,
});
export type StaffAccessInput = z.input<typeof staffAccessInput>;

/** Class teachers of one centre (requirements §5): every row's name, the ticked rows are active, plus one new name. */
export const staffMembersInput = z.object({
  institutionId: id,
  name: z.record(id, name).default({}),
  active: ids,
  newMember: z.object({ name: optName }).default({ name: null }),
});
export type StaffMembersInput = z.input<typeof staffMembersInput>;

export const copyFeesInput = z
  .object({ fromInstitutionId: id, toInstitutionId: id, academicYearId: id })
  .refine((c) => c.fromInstitutionId !== c.toInstitutionId, { message: "Pick another centre to copy from" });
export type CopyFeesInput = z.input<typeof copyFeesInput>;
