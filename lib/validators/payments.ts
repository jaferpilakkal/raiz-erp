import { z } from "zod";
import type { PaymentsFilters } from "@/lib/db/payments";

// a blank or unknown value (an "All" picker sends "") is dropped, never an error: the log and its CSV read alike
const field = <T extends z.ZodType>(t: T) => t.optional().catch(undefined);
const schema = z.object({
  from: field(z.iso.date()),
  to: field(z.iso.date()),
  mode: field(z.enum(["pos", "cash", "nomod", "account_transfer", "other", "cheque"])),
  by: field(z.union([z.uuid(), z.literal("link")])), // "link": paid online, by no member of staff
  institution: field(z.uuid()), // the dashboard's institution tab; F6 has no picker for it
});

/** F6's query string (the page's and the CSV route's) → filters; both dates default to `today`. */
export function parsePaymentsFilters(
  sp: Record<string, string | string[] | undefined>,
  today: string,
): PaymentsFilters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]);
  const p = schema.parse(Object.fromEntries(Object.keys(schema.shape).map((k) => [k, one(k)])));
  return { from: p.from ?? today, to: p.to ?? today, mode: p.mode, takenBy: p.by, institutionId: p.institution };
}
