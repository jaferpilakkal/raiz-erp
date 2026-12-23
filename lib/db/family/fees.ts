// What a family owes, in Fee accounts' own figures: the rows F1 reads for a year still open, `leftBalance` for one
// that has ended. PR 5 builds the parent's Fees on it.
import { inArray } from "drizzle-orm";
import { feeRows, pendingOf } from "@/lib/db/collection";
import { enrolment } from "@/lib/db/schema";
import type { Term } from "@/lib/fees/terms";
import { isOpen, type FamilyYear } from "./children";

/**
 * For each of these years: `pending` is what is due today, `toMonth` what is owed up to this month (F1's monthly view),
 * both 0 or more; an ended year owes its whole balance. `terms` are the ones not fully paid.
 */
export async function familyOwed(years: FamilyYear[], day: string) {
  const owing = years.filter((y) => isOpen(y) || y.balance > 0);
  const rows = owing.length
    ? await feeRows(
        [
          inArray(
            enrolment.id,
            owing.map((y) => y.enrolmentId),
          ),
        ],
        day,
        day.slice(0, 7),
      )
    : [];
  return new Map(
    owing.map((y) => {
      const row = rows.find((r) => r.id === y.enrolmentId)!;
      const terms = row.terms.flatMap((t, i) => (t.total > t.paid ? [(i + 1) as Term] : []));
      const owed = isOpen(y)
        ? { pending: pendingOf(row.terms), toMonth: row.pending }
        : { pending: y.balance, toMonth: y.balance };
      return [y.enrolmentId, { ...owed, terms }];
    }),
  );
}
