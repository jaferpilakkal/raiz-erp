import { z } from "zod";
import { EVERY_MONTH } from "@/lib/fees/terms";
import { blank } from "./application";

// Screen 6 (fees and approve). Every schema is strict: an unexpected key is refused, never written (standards §1.4).
const version = z.coerce.number().int().min(0).max(2_147_483_647); // 0: no plan row yet
/** Whole dirhams as typed: digits only, so "6,500", "6500.5" and "-1" are refused (ADR-005). */
const money = z
  .string({ error: "Enter an amount in whole dirhams" })
  .trim()
  .regex(/^\d{1,7}$/, "Whole dirhams only, like 350")
  .transform(Number);
const optMoney = z.preprocess(blank, money.optional());
/** A fee line's key: "tuition", "transport", "transport:<areaId>", a fee type's id or a one-off line's id (lib/applications/fee-plan). */
const lineKey = z.union([
  z.literal("tuition"),
  z.literal("transport"),
  z.string().regex(/^transport:[0-9a-f-]{36}$/),
  z.uuid(),
]);
const label = z.preprocess(blank, z.string().trim().max(60, "Keep the name under 60 characters").optional());

/** The fee list behind its switch: every amount, the ✕ ticks, and at most one "+ Add fee" line. */
export const feesInput = z
  .strictObject({
    version,
    amount: z.record(lineKey, money).default({}),
    shown: z.record(lineKey, money).default({}),
    remove: z.record(lineKey, z.literal("on")).default({}),
    addType: z.preprocess(blank, z.union([z.uuid(), z.literal("one_off")]).optional()),
    addLabel: label,
    addBasis: z.enum(["one_time", "monthly"], { error: "Choose one-time or monthly" }).default("one_time"),
    addAmount: optMoney,
    // the added fee's months (a mask over the year) or term (ADR-038); absent = the fee type's own, else all / Term 1
    addMonths: z.preprocess(
      blank,
      z.coerce.number().int().min(1, "Tick at least one month").max(EVERY_MONTH).optional(),
    ),
    addTerm: z.preprocess(
      blank,
      z.coerce
        .number()
        .pipe(z.union([z.literal(1), z.literal(2), z.literal(3)]))
        .optional(),
    ),
  })
  .superRefine((d, ctx) => {
    if (d.addType !== "one_off") return;
    if (!d.addLabel) ctx.addIssue({ code: "custom", path: ["addLabel"], message: "Name the fee, like Field trip" });
    if (d.addAmount === undefined) ctx.addIssue({ code: "custom", path: ["addAmount"], message: "Enter its amount" });
  })
  .transform(({ addType, addLabel, addBasis, addAmount, addMonths, addTerm, remove, ...d }) => ({
    ...d,
    remove: Object.keys(remove),
    add: addType
      ? {
          type: addType,
          label: addLabel ?? "",
          basis: addBasis,
          amount: addAmount ?? null,
          months: addMonths,
          term: addTerm,
        }
      : (null as null | {
          type: string;
          label: string;
          basis: "one_time" | "monthly";
          amount: number | null;
          months?: number;
          term?: 1 | 2 | 3;
        }),
  }));
export type FeesInput = z.output<typeof feesInput>;

/** The officer discount (one in Phase 1): a name, a percent and a flat amount, all off tuition (requirements §4.6). */
export const discountInput = z
  .strictObject({
    version,
    name: label,
    percent: z.preprocess(
      (v) => blank(v) ?? "0",
      z
        .string()
        .trim()
        .regex(/^\d{1,3}$/, "A whole percent, like 5")
        .transform(Number)
        .refine((n) => n <= 100, "At most 100%"),
    ),
    flat: z.preprocess((v) => blank(v) ?? "0", money),
  })
  .superRefine((d, ctx) => {
    if (!d.name && (d.percent > 0 || d.flat > 0))
      ctx.addIssue({ code: "custom", path: ["name"], message: "Name the discount, like Staff child" });
  })
  .transform((d) => ({ ...d, name: d.name ?? null }));
export type DiscountInput = z.output<typeof discountInput>;

/**
 * Approve on screen 6: the plan's version and the fees as the page showed them (`feeFingerprint`), so approval refuses
 * fees that changed since. `confirmLink`: the officer says a re-registration is the child already holding the number.
 */
export const approveInput = z
  .strictObject({ version, fees: z.string().min(1).max(8000), confirmLink: z.literal("on").optional() })
  .transform((d) => ({ confirmLink: d.confirmLink === "on", seen: { version: d.version, fees: d.fees } }));

/** Bulk approve on screen 4: the ticked rows. */
export const bulkApproveInput = z
  .strictObject({ approve: z.record(z.uuid(), z.literal("on")).default({}) })
  .transform((d) => Object.keys(d.approve))
  .refine((ids) => ids.length > 0, "Tick the forms to approve")
  .refine((ids) => ids.length <= 100, "Approve at most 100 forms at once");
