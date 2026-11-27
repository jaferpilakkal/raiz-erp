import { z } from "zod";
import type { CollectionFilters } from "@/lib/db/collection";

// a blank or unknown value (an "All" picker sends "") is dropped, never an error: the list and its CSV read alike
const field = <T extends z.ZodType>(t: T) => t.optional().catch(undefined);
const filterSchema = z.object({
  year: field(z.uuid()),
  institution: field(z.uuid()),
  grade: field(z.uuid()),
  division: field(z.uuid()),
  payment: field(z.enum(["pending", "paid", "overpaid", "all"])),
  term: field(z.coerce.number().pipe(z.union([z.literal(1), z.literal(2), z.literal(3)]))),
});

/** F1's query string (the page's and the CSV route's) → filters; the year falls back to the current one at the caller. */
export function parseCollectionFilters(
  sp: Record<string, string | string[] | undefined>,
): Partial<Omit<CollectionFilters, "yearId">> & { year?: string } {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]);
  const p = filterSchema.parse(Object.fromEntries(Object.keys(filterSchema.shape).map((k) => [k, one(k)])));
  const f = {
    year: p.year,
    institutionId: p.institution,
    gradeId: p.grade,
    divisionId: p.division,
    payment: p.payment,
    term: p.term,
  };
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));
}

/** Collect fee (F3): whole dirhams like the fee screens, 1 to 9,999,999 (the payment table's own check). */
export const collectInput = z
  .strictObject({
    enrolmentId: z.uuid(),
    amount: z
      .union([
        z.number().int("Whole dirhams only, like 350"),
        // digits only, as the fee screens: "1e3", "0x3E8" and "1622.0" are refused (ADR-005)
        z
          .string({ error: "Enter an amount in whole dirhams" })
          .trim()
          .regex(/^\d{1,7}$/, "Whole dirhams only, like 350")
          .transform(Number),
      ])
      .pipe(z.number().min(1, "Enter an amount").max(9_999_999, "That is too large")),
    mode: z.enum(["pos", "cash", "nomod", "account_transfer", "other"]),
    reference: z.string().trim().max(100, "Keep the reference under 100 characters").default(""),
    note: z.string().trim().max(300, "Keep the note under 300 characters").default(""),
    receivedOn: z.iso.date(),
  })
  .superRefine((d, ctx) => {
    if (d.mode !== "cash" && !d.reference)
      ctx.addIssue({
        code: "custom",
        path: ["reference"],
        message: "Enter the reference (needed for every mode but Cash)",
      });
    if (d.mode === "other" && !d.note)
      ctx.addIssue({ code: "custom", path: ["note"], message: "Say what the other mode is" });
  });
export type CollectInput = z.output<typeof collectInput>;
