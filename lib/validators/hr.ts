import { z } from "zod";
import { daysBetween } from "@/lib/books/dates";
import {
  contractType,
  hrListKind,
  leaveDecision,
  leavingReason,
  staffFileKind,
  staffGender,
  unpaidFrom as unpaidFromEnum,
} from "@/lib/db/schema";
import { filsFrom } from "@/lib/books/money";
import { MOST_MONTHS } from "@/lib/hr/labels";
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

/** An employment from before Raiz kept salaries (H3): only its dates, added behind the Job switch. */
const earlier = z.object({
  earlierInstitution: optional(z.uuid("Choose the institution of the earlier employment")),
  earlierFrom: optional(day),
  earlierTo: optional(day),
});
const earlierWhole = (d: z.output<typeof earlier> & { joinedOn: string }, ctx: z.RefinementCtx) => {
  const { earlierInstitution: at, earlierFrom: from, earlierTo: to } = d;
  const refuse = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (!at && !from && !to) return;
  if (!at) return refuse("earlierInstitution", "Choose the institution of the earlier employment");
  if (!from) return refuse("earlierFrom", "Give the first day of the earlier employment");
  if (!to) return refuse("earlierTo", "Give the last day of the earlier employment");
  if (to < from) refuse("earlierTo", "The earlier employment cannot end before it starts");
  if (to >= d.joinedOn) refuse("earlierTo", "The earlier employment ends before this joining date");
};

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

/** What the find box was given (H4): a whole Emirates ID number, or a name, which is whatever has a letter in it. */
export const findStaffInput = z
  .object({ q: need("An Emirates ID or a name").min(2, "Type more of the name") })
  .transform(({ q }, ctx): { emiratesId?: string; name?: string } => {
    if (/\p{L}/u.test(q)) return { name: q };
    const number = emiratesId.safeParse(q);
    if (number.success) return { emiratesId: number.data };
    ctx.addIssue({ code: "custom", path: ["q"], message: "Type the whole Emirates ID number, 15 digits, or a name" });
    return z.NEVER;
  });
export type FindStaffInput = z.output<typeof findStaffInput>;

/** A new employment of a person Raiz knows (H4): only what belongs to it is asked. */
export const startEmploymentInput = z
  .object({ institutionId: id, ...job.shape, ...salary.shape, ...files.shape })
  .superRefine(datesInOrder)
  .superRefine(newAllowanceWhole);
export type StartEmploymentInput = z.output<typeof startEmploymentInput>;

/** `stamp` (lib/books/seen) of the section as its form was opened. */
const seen = z.string().max(64).default("");
/** The sections of a profile (H3) that are the record's own columns, each behind its own switch. */
export const staffInputs = {
  person: person.extend({ seen }),
  job: job
    .extend({ seen, ...earlier.shape })
    .superRefine(datesInOrder)
    .superRefine(earlierWhole),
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

const ticked = z.literal("on").optional();
/** Removing a staff member (H5): a move names the other institution, and may keep this one's roles. Then coming back. */
export const leavingInput = z
  .object({
    lastDay: day,
    reason: z.enum(leavingReason.enumValues, { error: "Choose a reason" }),
    to: optional(z.uuid()),
    keepsRoles: ticked,
  })
  .transform(({ to, keepsRoles, ...d }) =>
    d.reason === "moved" ? { ...d, to, keepsRoles: keepsRoles === "on" } : { ...d, to: null, keepsRoles: false },
  );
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
/** After it (H13): the logins still without a record, only those that were given one. */
export const linkInput = z
  .object({ login: z.record(id, z.object({ to: z.union([z.uuid(), z.literal("")]) })).default({}) })
  .refine((d) => Object.values(d.login).some((l) => l.to), "Choose a staff record first");
export type LinkInput = z.output<typeof linkInput>;

/** The dates of a leave, asked the same way on H6 and on the Teachers' leave (T4). */
export const leaveDates = {
  length: z.enum(["days", "half"], { error: "Choose whole days or half a day" }),
  from: day,
  to: optional(day),
  long: ticked,
};
type TypedDates = { length: "days" | "half"; from: string; to: string | null; long?: "on" };
export const wholeOrHalf = <T extends TypedDates>({ length, to, long, ...d }: T) => {
  const half = length === "half";
  return { ...d, half, to: half || !to ? d.from : to, long: !half && long === "on" };
};
export const leaveRange = (d: { from: string; to: string }, ctx: z.RefinementCtx) => {
  if (d.to < d.from) ctx.addIssue({ code: "custom", path: ["to"], message: "The last day cannot be before the first" });
  if (daysBetween(d.from, d.to) > 366)
    ctx.addIssue({ code: "custom", path: ["to"], message: "A leave is at most a year long" });
};

/** A leave (H6): whole days, or half of one. */
export const leaveInput = z
  .object({
    employmentId: z.uuid("Choose a person"),
    /** The institution it is entered at, where the person teaches; not said on H6, which enters at the employer. */
    at: z.uuid().optional(),
    ...leaveDates,
  })
  .transform(wholeOrHalf)
  .superRefine(leaveRange);
export type LeaveInput = z.output<typeof leaveInput>;

/** How a leave is paid, each choice with its proof; "none" takes the decision back. */
export const verifyInput = z
  .object({
    decision: z.enum([...leaveDecision.enumValues, "none"], { error: "Choose how the leave is paid" }),
    certificate: ticked,
    reason: optional(z.string().trim().max(300, "Keep the reason under 300 characters")),
    unpaidFrom: optional(z.enum(unpaidFromEnum.enumValues)),
    seen,
  })
  .superRefine((d, ctx) => {
    const missing = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (d.decision === "paid_medical" && !d.certificate)
      missing("certificate", "Tick that a valid medical certificate was received");
    if (d.decision === "paid_special" && !d.reason) missing("reason", "Write the special reason");
    if (d.decision === "unpaid" && !d.unpaidFrom) missing("unpaidFrom", "Choose what the unpaid days are taken off");
  })
  .transform(({ decision, reason, unpaidFrom, seen }) => ({
    decision: decision === "none" ? null : decision,
    reason: decision === "paid_special" ? reason : null,
    unpaidFrom: decision === "unpaid" ? unpaidFrom : null,
    seen,
  }));
export type VerifyInput = z.output<typeof verifyInput>;

/** An academic year's holidays (H13), all in one form; its dates are checked where they are read (`saveHolidays`). */
export const holidaysInput = z
  .object({
    institutionId: id,
    year: z.uuid("Choose an academic year"),
    from: z.record(id, day).default({}),
    to: z.record(id, day).default({}),
    name: z.record(id, need("Each holiday's name", 80)).default({}),
    remove: z.record(id, z.literal("on")).default({}),
    newFrom: optional(day),
    newTo: optional(day),
    newName: optional(z.string().trim().max(80, "Keep the holiday's name under 80 characters")),
    seen,
  })
  .transform((d, ctx) => {
    const refuse = (message: string, path: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const rows: Record<string, { from: string; to: string; name: string }> = {};
    for (const [key, name] of Object.entries(d.name))
      if (d.from[key] && d.to[key]) rows[key] = { name, from: d.from[key], to: d.to[key] };
    const { newFrom, newTo, newName } = d;
    if ((newFrom || newTo || newName) && !(newFrom && newName))
      refuse("Give the new holiday a name and its first day", newName ? "newFrom" : "newName");
    const added = newFrom && newName ? { from: newFrom, to: newTo ?? newFrom, name: newName } : null;
    for (const h of [...Object.values(rows), ...(added ? [added] : [])])
      if (h.to < h.from) refuse(`${h.name}: the last day cannot be before the first`, "to");
    return { institutionId: d.institutionId, year: d.year, rows, added, removed: Object.keys(d.remove), seen: d.seen };
  });
export type HolidaysInput = z.output<typeof holidaysInput>;

/** An unknown value is no filter. */
const chosen = z.uuid().optional().catch(undefined);
/** The staff list's filters (H2). */
export const staffFilters = z.object({
  status: z.enum(["active", "inactive"]).catch("active").default("active"),
  department: chosen,
  jobTitle: chosen,
});
export type StaffFilters = z.output<typeof staffFilters>;

/** The leave list's filters (H6). */
export const leaveFilters = z.object({
  from: z.string().regex(/^2\d{3}-(0[1-9]|1[0-2])$/).optional().catch(undefined), // prettier-ignore
  person: chosen,
  state: z.enum(["open", "paid", "unpaid"]).optional().catch(undefined),
});
export type LeaveFilters = z.output<typeof leaveFilters>;

// ---- Salaries (H7) and advances (H9): amounts arrive as typed ("300", "53.33") and leave as integer fils ----
const money = z.string({ error: "Enter an amount, like 300 or 53.33" }).transform((typed, ctx) => {
  const fils = filsFrom(typed);
  if (fils && fils <= 100_000_000) return fils; // a million dirhams: more is a slip of the finger
  ctx.addIssue({ code: "custom", message: "Enter an amount, like 300 or 53.33" });
  return z.NEVER;
});
const aMonth = z.string().regex(/^2\d{3}-(0[1-9]|1[0-2])$/, "Choose a month");
const what = (label: string) => need(label, 160);

/** A bonus for everyone ticked: each person's own amount. */
export const bonusInput = z
  .object({
    institutionId: id,
    month: aMonth,
    what: what("What the bonus is for"),
    who: z.record(id, z.object({ ok: ticked, amount: z.string().default("") })).default({}),
  })
  .transform(({ who, ...d }, ctx) => {
    const rows = Object.entries(who).flatMap(([employmentId, w]) => {
      if (!w.ok) return [];
      const fils = money.safeParse(w.amount);
      if (fils.success) return [{ employmentId, fils: fils.data }];
      ctx.addIssue({ code: "custom", path: ["who"], message: "Enter an amount for everyone ticked" });
      return [];
    });
    if (!rows.length) ctx.addIssue({ code: "custom", path: ["who"], message: "Tick who gets it" });
    return { ...d, kind: "bonus" as const, rows };
  });
export const deductionInput = z
  .object({
    institutionId: id,
    month: aMonth,
    employmentId: z.uuid("Choose a person"),
    amount: money,
    what: what("Reason"),
  })
  .transform(({ employmentId, amount, ...d }) => ({
    ...d,
    kind: "deduction" as const,
    rows: [{ employmentId, fils: amount }],
  }));
/** Only for a bonus, deduction or advance of a finalized month: one from leave is made by itself. */
export const arrearInput = z
  .object({
    institutionId: id,
    month: aMonth,
    employmentId: z.uuid("Choose a person"),
    sign: z.enum(["plus", "minus"], { error: "Choose plus or minus" }),
    amount: money,
    what: what("Reason"),
  })
  .transform(({ employmentId, amount, sign, ...d }) => ({
    ...d,
    kind: "arrear" as const,
    rows: [{ employmentId, fils: sign === "minus" ? -amount : amount }],
  }));
export type AdjustmentsInput = z.output<typeof bonusInput> | z.output<typeof deductionInput> | z.output<typeof arrearInput>; // prettier-ignore

export const advanceInput = z
  .object({
    institutionId: id,
    employmentId: z.uuid("Choose a person"),
    amount: money,
    months: z.coerce.number({ error: "Choose over how many months" }).int().min(1).max(MOST_MONTHS),
    first: aMonth,
  })
  .transform(({ amount, ...d }) => ({ ...d, fils: amount }));
export type AdvanceInput = z.output<typeof advanceInput>;

/** Finalize (H8): `seen` is what the sheet came to when the button was pressed. */
export const finalizeInput = z.object({ institutionId: id, month: aMonth, seen: z.string().max(64) });
export type FinalizeInput = z.output<typeof finalizeInput>;
const account = z.uuid("Choose the account").optional();
export const paidInput = z.object({ paidOn: day, bankFrom: account, handFrom: account });
export type PaidInput = z.output<typeof paidInput>;
/** The accountant pays out an advance (A6). */
export const payAdvanceInput = z.object({ from: account, date: day });
export type PayAdvanceInput = z.output<typeof payAdvanceInput>;
export const finalizeLastInput = finalizeInput.pick({ seen: true });

// ---- Appraisals (H10) and warnings (H11) ----
export const startAppraisalInput = z
  .object({ employmentId: z.uuid("Choose a person"), from: aMonth, to: aMonth })
  .refine((d) => d.from <= d.to, { path: ["to"], message: "The last month cannot be before the first" });
export type StartAppraisalInput = z.output<typeof startAppraisalInput>;
export const fillAppraisalInput = z.object({
  marks: z.record(id, z.coerce.number().int().min(1).max(5), { error: "Give each point a mark from 1 to 5" }),
  wentWell: need("What went well", 2000),
  improve: need("What to improve", 2000),
});
export type FillAppraisalInput = z.output<typeof fillAppraisalInput>;
export const sendBackInput = z.object({ note: need("What to change", 1000) });
/** Finish, with the new salary when a raise is ticked: the same fields as on the profile. */
export const finishAppraisalInput = z.looseObject({ seen, raise: ticked }).transform((d, ctx) => {
  if (!d.raise) return { seen: d.seen, raise: null };
  const raise = salaryInput.safeParse(d);
  if (raise.success) return { seen: d.seen, raise: raise.data };
  for (const i of raise.error.issues) ctx.addIssue({ code: "custom", path: i.path, message: i.message });
  return z.NEVER;
});
export type FinishAppraisalInput = z.output<typeof finishAppraisalInput>;

export const addWarningInput = z.object({
  employmentId: z.uuid("Choose a person"),
  givenOn: day,
  reason: need("Reason", 500),
  doc: z.object({ warning: partTokens }).default({ warning: [] }),
});
export type AddWarningInput = z.output<typeof addWarningInput>;
export const warningsInput = z.object({
  seen,
  givenOn: z.record(id, day).default({}),
  reason: z.record(id, need("Reason", 500)).default({}),
  gone: z.record(id, z.literal("on")).default({}),
});
export type WarningsInput = z.output<typeof warningsInput>;
