import { z } from "zod";
import { contractType, hrListKind, leavingReason, staffFileKind, staffGender } from "@/lib/db/schema";
import { blank, day, email, emiratesId, phone } from "./application";
import { list } from "./books";
import { partTokens } from "./documents";
import { uaeIban } from "./masters";

// The HR portal's forms (plan M18). Salaries are whole dirhams.

const id = z.uuid("Choose an option");
const need = (what: string, max = 120) =>
  z
    .string({ error: `${what} is required` })
    .trim()
    .min(1, `${what} is required`)
    .max(max, `${what}: keep it under ${max} characters`);
const optional = <T extends z.ZodType>(rule: T) =>
  z.preprocess(blank, rule.optional()).transform((v) => (v ?? null) as z.output<T> | null);
const dirhams = (what: string) =>
  z
    .string({ error: `${what}: whole dirhams, 0 if none` })
    .trim()
    .regex(/^\d{1,7}$/, `${what}: whole dirhams, 0 if none`)
    .transform(Number);

/** A UAE mobile as everywhere else, or a number abroad with its country code: an emergency contact may live there. */
const contactPhone = z.string().transform((typed, ctx) => {
  const abroad = typed.replace(/[\s\-().]/g, "").replace(/^00/, "+");
  if (/^\+(?!971)\d{8,15}$/.test(abroad)) return abroad;
  const here = phone.safeParse(typed);
  if (here.success) return here.data;
  ctx.addIssue({
    code: "custom",
    message: "Enter the emergency contact number, like 50 000 0000, or with + and the country code",
  });
  return z.NEVER;
});

const years = (d: string) => new Date().getUTCFullYear() - Number(d.slice(0, 4));

const person = z.object({
  fullName: need("Full name"),
  dob: day.refine((d) => years(d) >= 15 && years(d) <= 90, "Enter the person's own date of birth"),
  gender: z.enum(staffGender.enumValues, { error: "Choose a gender" }),
  nationality: need("Nationality", 80),
  mobile: phone,
  emergencyMobile: contactPhone,
  email: email.transform((e) => e?.toLowerCase() ?? null),
});
const job = z.object({
  jobTitleId: z.uuid("Choose a job title"),
  departmentId: z.uuid("Choose a department"),
  joinedOn: day,
  contractType: optional(z.enum(contractType.enumValues)),
  probationEnds: optional(day),
  contractEnds: optional(day),
  ministryNo: z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/[\s-]/g, "") : v),
    optional(z.string().regex(/^\d{14}$/, "The ministry person number is 14 digits")),
  ),
});
const bank = z.object({ bank: need("Bank", 80), iban: uaeIban });
const salary = z.object({
  basic: dirhams("Basic salary"),
  allowance: z.record(id, dirhams("Each allowance")).default({}),
  /** An allowance the short list does not have yet: it joins the list. */
  newAllowance: optional(z.string().trim().max(80, "Keep the allowance's name under 80 characters")),
  newAllowanceAmount: optional(dirhams("The new allowance")),
});
const kind = z.enum(staffFileKind.enumValues);
const files = z.object({
  doc: z.partialRecord(kind, partTokens).default({}),
  emiratesId: optional(emiratesId),
  expiresOn: z.partialRecord(kind, optional(day)).default({}),
});

type Dates = Pick<z.output<typeof job>, "joinedOn" | "probationEnds" | "contractEnds">;
const datesInOrder = (d: Dates, ctx: z.RefinementCtx) => {
  if (d.probationEnds && d.probationEnds < d.joinedOn)
    ctx.addIssue({ code: "custom", path: ["probationEnds"], message: "Probation cannot end before the joining date" });
  if (d.contractEnds && d.contractEnds < d.joinedOn)
    ctx.addIssue({
      code: "custom",
      path: ["contractEnds"],
      message: "The contract cannot end before the joining date",
    });
};
const newAllowanceWhole = (
  d: Pick<z.output<typeof salary>, "newAllowance" | "newAllowanceAmount">,
  ctx: z.RefinementCtx,
) => {
  if ((d.newAllowance === null) !== (d.newAllowanceAmount === null))
    ctx.addIssue({
      code: "custom",
      path: [d.newAllowance === null ? "newAllowance" : "newAllowanceAmount"],
      message: "Give the new allowance a name and an amount",
    });
};

/** Add a staff member (H4). No role is asked: an admin gives one later, on the profile. */
export const addStaffInput = z
  .object({ institutionId: id, ...person.shape, ...job.shape, ...bank.shape, ...salary.shape, ...files.shape })
  .superRefine(datesInOrder)
  .superRefine(newAllowanceWhole);
export type AddStaffInput = z.output<typeof addStaffInput>;

/** `stamp` (lib/books/seen) of the section as its form was opened. */
const seen = z.string().max(64).default("");
/** The sections of a profile (H3) that are the record's own columns, each behind its own switch. */
export const staffInputs = {
  person: person.extend({ seen }),
  job: job.extend({ seen }).superRefine(datesInOrder),
  bank: bank.extend({ seen }),
};
export type StaffSection = keyof typeof staffInputs;
export type StaffSave = { [K in StaffSection]: z.output<(typeof staffInputs)[K]> };

/** A salary "from" a month; the same month again replaces it. */
export const salaryInput = salary
  .extend({ fromMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose the month it starts from"), seen })
  .superRefine(newAllowanceWhole);
export type SalaryInput = z.output<typeof salaryInput>;

export const staffFilesInput = files.extend({ seen });
export type StaffFilesInput = z.output<typeof staffFilesInput>;

/** HR's short lists (H13), all in one form. */
export const hrListsInput = z.object({
  ...list,
  newName: z
    .partialRecord(
      z.enum(hrListKind.enumValues),
      optional(z.string().trim().max(80, "Keep each name under 80 characters")),
    )
    .default({}),
});
export type HrListsInput = z.output<typeof hrListsInput>;

/** Removing a staff member (H5), and coming back. */
export const leavingInput = z.object({
  lastDay: day,
  reason: z.enum(leavingReason.enumValues, { error: "Choose a reason" }),
});
export type LeavingInput = z.output<typeof leavingInput>;
export const comeBackInput = z.object({ joinedOn: day });
export type ComeBackInput = z.output<typeof comeBackInput>;

/** The one join (H13): each login's and each name's staff record, or nobody's, every line ticked. */
const joined = z
  .record(
    id,
    z.object({
      to: z.union([z.uuid(), z.literal("none")], { error: "Choose a staff record on every line" }),
      ok: z.literal("on", { error: "Tick every line once you have checked it" }),
    }),
  )
  .default({});
export const joinInput = z.object({ login: joined, name: joined });
export type JoinInput = z.output<typeof joinInput>;

/** The staff list's filters (H2); an unknown value is no filter. */
const chosen = z.uuid().optional().catch(undefined);
export const staffFilters = z.object({
  status: z.enum(["active", "inactive"]).catch("active").default("active"),
  department: chosen,
  jobTitle: chosen,
});
export type StaffFilters = z.output<typeof staffFilters>;
