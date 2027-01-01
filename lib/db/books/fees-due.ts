// Fees due on the dashboard (design README §1.9): what an academic year bills by fee type and term, what has been
// collected of it and what is due, from the same rows as Fee collection's list.
import { eq } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { collectionScope, feeRows } from "@/lib/db/collection";
import { db } from "@/lib/db/client";
import { academicYear, enrolment } from "@/lib/db/schema";
import { feeYearColumns } from "@/lib/db/fee-plan";
import type { Aed } from "@/lib/fees";
import { lineByTerm, termStart, type Term } from "@/lib/fees/terms";
import { formatYear } from "@/lib/format";

type ByTerm = [Aed, Aed, Aed];
export type FeesDue = {
  year: string;
  /** The day each term is due. */
  due: [string, string, string];
  types: { label: string; terms: ByTerm }[];
  /** Up to what each term comes to, so that the total less this is what is due: money paid over it stays out. */
  collected: ByTerm;
};

/** The figures of one institution's year on a day: the fee plans as they stand, and what was paid by then. */
export async function feesDue(user: AuthUser, institutionId: string, yearId: string, on: string): Promise<FeesDue> {
  const scope = collectionScope(user);
  if (!scope) throw new Error("Fee collection is not open to this user");
  const own = eq(enrolment.institutionId, institutionId);
  const [[year], rows] = await Promise.all([
    db()
      .select({ label: academicYear.label, ...feeYearColumns })
      .from(academicYear)
      .where(eq(academicYear.id, yearId)),
    feeRows([scope, own, eq(enrolment.academicYearId, yearId)], on, undefined, undefined, on),
  ]);
  if (!year) throw new Error("No such academic year");
  const types = new Map<string, ByTerm>();
  const plus = (a: ByTerm, b: ByTerm) => a.map((x, t) => x + b[t]!) as ByTerm;
  for (const { plan } of rows)
    for (const line of plan?.lines ?? [])
      types.set(line.label, plus(types.get(line.label) ?? [0, 0, 0], lineByTerm(line, plan!)));
  return {
    year: formatYear(year.label),
    due: ([1, 2, 3] as Term[]).map((t) => termStart(t, year)) as FeesDue["due"],
    types: [...types].map(([label, terms]) => ({ label, terms })),
    collected: rows.reduce((sum, r) => plus(sum, r.terms.map((t) => Math.min(t.paid, t.total)) as ByTerm), [
      0, 0, 0,
    ] as ByTerm),
  };
}
