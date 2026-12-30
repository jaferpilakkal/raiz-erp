import { z } from "zod";
import type { CollectionFilters } from "@/lib/db/collection";
import { EVERY_MONTH } from "@/lib/fees/terms";
import { yearName } from "./application";

// a blank or unknown value (an "All" picker sends "") is dropped, never an error: the list and its CSV read alike
const field = <T extends z.ZodType>(t: T) => t.optional().catch(undefined);
const filterSchema = z.object({
  year: yearName,
  institution: field(z.uuid()),
  grade: field(z.uuid()),
  division: field(z.uuid()),
  payment: field(z.enum(["pending", "paid", "overpaid", "all"])),
  term: field(z.coerce.number().pipe(z.union([z.literal(1), z.literal(2), z.literal(3)]))),
  month: field(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)), // the monthly view (ADR-041): "2027-10"
});

/**
 * F1's query string (the page's and the CSV route's) → filters; the year falls back to the current one at the caller.
 * No payment filter (or an unknown one) is Pending; `all` is every student (the owner, 9 Dec 2026).
 */
export function parseCollectionFilters(
  sp: Record<string, string | string[] | undefined>,
): Partial<Omit<CollectionFilters, "yearIds">> & { year?: string } {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]);
  const p = filterSchema.parse(Object.fromEntries(Object.keys(filterSchema.shape).map((k) => [k, one(k)])));
  const f = {
    year: p.year,
    institutionId: p.institution,
    gradeId: p.grade,
    divisionId: p.division,
    payment: p.payment ?? "pending",
    // a month and a term never go together: the month wins (the page clears one when the other is chosen)
    term: p.month ? undefined : p.term,
    month: p.month,
  };
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));
}

/** F1's "Send fee reminder": the ticked students of the Pending tab (the header box ticks all shown). */
export const remindInput = z
  .object({ remind: z.record(z.uuid(), z.literal("on")).default({}) })
  .transform((d) => Object.keys(d.remind))
  .refine((ids) => ids.length > 0, "Tick the students to remind")
  .refine((ids) => ids.length <= 200, "Send at most 200 reminders at a time");

// digits only, as the fee screens: "1e3", "0x3E8", "1622.0" and 100.5 are refused (ADR-005). One string schema, a
// number read as its digits, so a refusal says why (a union only said "Invalid input": UAT finding F5).
const amountField = z
  .preprocess(
    (v) => (typeof v === "number" ? String(v) : v),
    z
      .string({ error: "Enter an amount in whole dirhams" })
      .trim()
      .regex(/^\d+$/, "Whole dirhams only, like 350")
      .max(7, "That is too large")
      .transform(Number),
  )
  .pipe(z.number().min(1, "Enter an amount").max(9_999_999, "That is too large"));
const refundMode = z.enum(["pos", "cash", "nomod", "account_transfer", "other"]);
const collectMode = z.enum([...refundMode.options, "cheque"]);
const referenceField = z.string().trim().max(100, "Use at most 100 characters for the reference").default("");
const needsReference = (d: { mode: string; reference: string }, ctx: z.RefinementCtx) => {
  if (d.mode !== "cash" && !d.reference)
    ctx.addIssue({
      code: "custom",
      path: ["reference"],
      message: "Enter the reference (needed for every mode but Cash)",
    });
};

/** Collect fee (F3): whole dirhams like the fee screens, 1 to 9,999,999 (the payment table's own check). */
export const collectInput = z
  .strictObject({
    enrolmentId: z.uuid(),
    amount: amountField,
    mode: collectMode,
    reference: referenceField,
    note: z.string().trim().max(300, "Keep the note under 300 characters").default(""),
    receivedOn: z.iso.date(),
  })
  .superRefine((d, ctx) => {
    needsReference(d, ctx);
    if (d.mode === "other" && !d.note)
      ctx.addIssue({ code: "custom", path: ["note"], message: "Say what the other mode is" });
  });
export type CollectInput = z.output<typeof collectInput>;

// F2 behind the switch (plan M13 decisions 3-6). The client sends only what changed; a whole-dirham amount is an integer.
const dirhams = z
  .number({ error: "Enter an amount in whole dirhams" })
  .int("Whole dirhams only, like 350")
  .min(0)
  .max(9_999_999);
const version = z.number().int().min(0).max(2_147_483_647);
const reason = z.string().trim().max(300, "Keep the reason under 300 characters").default("");

// an added monthly fee's months (ADR-038); absent = this month to the year's last
const addMonths = z.number().int().min(1, "Tick at least one month").max(EVERY_MONTH).optional();

export const feeLinesInput = z.strictObject({
  enrolmentId: z.uuid(),
  version,
  rows: z
    .array(
      z.strictObject({
        id: z.uuid(),
        mask: z.number().int().min(0).max(EVERY_MONTH).optional(),
        amount: dirhams.optional(),
        removed: z.boolean().optional(),
        // a month's own figure by its place in the plan's year; null = the usual figure (owner, 7 Dec 2026, ADR-038)
        figures: z.array(dirhams.nullable()).min(1).max(31).optional(),
      }),
    )
    .max(100)
    .default([]),
  // no transport: its months and area are Transportation's alone (stage 3, DR-68)
  add: z
    .strictObject({
      type: z.literal("particular"),
      label: z.string().trim().min(1, "Name the fee, like Field trip").max(60, "Keep the name under 60 characters"),
      basis: z.enum(["one_time", "monthly"], { error: "Choose one-time or monthly" }),
      amount: dirhams.min(1, "Enter its amount"),
      months: addMonths,
      term: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    })
    .optional(),
  reason,
});
export type FeeLinesInput = z.output<typeof feeLinesInput>;

/** The officer's discount on F2: a name, a percent and a flat amount, all off tuition (as screen 6's box). */
export const discountInput = z
  .strictObject({
    enrolmentId: z.uuid(),
    version,
    name: z.string().trim().max(60, "Keep the name under 60 characters").default(""),
    percent: z.number().int("A whole percent, like 5").min(0).max(100, "At most 100%").default(0),
    flat: dirhams.default(0),
    reason,
  })
  .superRefine((d, ctx) => {
    if (!d.name && (d.percent > 0 || d.flat > 0))
      ctx.addIssue({ code: "custom", path: ["name"], message: "Name the discount, like Staff child" });
  });
export type DiscountInput = z.output<typeof discountInput>;

// Money back (plan M14 decisions 2-4). The workflows re-check scope, the overpaid figure and the numbers.
const moneyReason = z.string().trim().min(1, "Give the reason").max(300, "Keep the reason under 300 characters");

/** Carry an overpaid term forward: Term 3 has no next term. */
export const carryInput = z.strictObject({
  enrolmentId: z.uuid(),
  term: z.coerce.number().pipe(z.union([z.literal(1), z.literal(2)])),
  /** The overpaid figure the user confirmed: a carry is final, so a figure that has since changed is refused. */
  amount: amountField,
});
export type CarryInput = z.output<typeof carryInput>;

const term123 = z.coerce.number().pipe(z.union([z.literal(1), z.literal(2), z.literal(3)]));
const notAfter = (today: string) => z.iso.date().refine((d) => d <= today, "The date cannot be in the future");

/** Refund: `today` (the UAE day, from the caller) bounds the date, so the schema is built per request. */
export const refundInput = (today: string) =>
  z
    .strictObject({
      enrolmentId: z.uuid(),
      term: term123,
      amount: amountField,
      refundedOn: notAfter(today),
      mode: refundMode,
      reference: referenceField,
      reason: moneyReason,
    })
    .superRefine(needsReference);
export type RefundInput = z.output<ReturnType<typeof refundInput>>;

/** The officer's request for a refund (the owner, 8 Dec 2026); the workflow holds the amount to what is overpaid. */
export const refundRequestInput = z.strictObject({
  enrolmentId: z.uuid(),
  term: term123,
  amount: amountField,
  reason: moneyReason,
});
export type RefundRequestInput = z.output<typeof refundRequestInput>;

/** Approving a request: the refund's own date, method and reference; its term, amount and reason are the request's. */
export const approveRequestInput = (today: string) =>
  z
    .strictObject({ requestId: z.uuid(), refundedOn: notAfter(today), mode: refundMode, reference: referenceField })
    .superRefine(needsReference);
export type ApproveRequestInput = z.output<ReturnType<typeof approveRequestInput>>;

export const declineRequestInput = z.strictObject({ requestId: z.uuid(), reason: moneyReason });
export type DeclineRequestInput = z.output<typeof declineRequestInput>;

export const cancelInput = z.strictObject({ paymentId: z.uuid(), reason: moneyReason });
export type CancelInput = z.output<typeof cancelInput>;

/** "For a student" in Payments to match (P12). */
export const matchInput = z.object({ id: z.uuid(), enrolmentId: z.uuid({ error: "Choose the student" }) });
/** The fee account's "Payment link": This month, or Everything pending. */
export const payLinkInput = z.object({ enrolmentId: z.uuid(), what: z.enum(["month", "all"]) });
