// What HR posts in the books (remaining-portals §2.6), called inside HR's own transactions as Fee collection calls
// `fees`: an advance paid out, a month's salaries finalized, the same paid. HR's workflow has authorized the actor; the
// books' start calls them for what HR did since their first day (`lib/workflows/hr/books.ts`).
import { and, eq } from "drizzle-orm";
import { countsOn, monthEnd } from "@/lib/books/dates";
import { move, opposite, salary, type Line, type Open, type Place } from "@/lib/books/rules";
import type { Tx } from "@/lib/db/client";
import { bookAccount, bookItem, bookLine } from "@/lib/db/schema";
import { openBooks, postEntry } from "./post";

type By = { institutionId: string; createdBy: string };

/** The open item an entry started on the account Raiz knows by `key`, if any: HR keeps it, to take it off later. */
async function itemOf(tx: Tx, entryId: string, key: string): Promise<string | null> {
  const [i] = await tx
    .select({ id: bookItem.id })
    .from(bookLine)
    .innerJoin(bookItem, eq(bookItem.id, bookLine.itemId))
    .innerJoin(bookAccount, and(eq(bookAccount.id, bookItem.accountId), eq(bookAccount.key, key)))
    .where(eq(bookLine.entryId, entryId));
  return i?.id ?? null;
}

/** An advance HR added, paid out by the accountant: the person owes it, and it is no expense. Returns what they owe. */
export async function payOutAdvance(
  tx: Tx,
  { institutionId, createdBy, partyId, fils, from, date }: By & { partyId: string; fils: number; from: Place; date: string }, // prettier-ignore
): Promise<string | null> {
  const b = await openBooks(tx, institutionId);
  if (!b || date < b.goLive) return null;
  const what = "Salary advance";
  const entryId = await postEntry(
    tx,
    { institutionId, kind: "advance", entryDate: date, what, partyId, createdBy },
    move(from, { opens: { key: "people_owe", what, partyId } }, fils),
  );
  return itemOf(tx, entryId, "people_owe");
}

/**
 * A month's salaries finalized, or one person's last salary: an expense of the month worked, dated `today` or on that
 * month's last day once it is over, but never before the books' first day (DR-75). `gross` is before advances come off,
 * `recovered` what comes off each of them. Returns the Salaries to pay it leaves; null when advances took all of it, and
 * when it was finalized before the books started, which the opening balances hold. With nothing left to pay it shows
 * on the sheet at once, so it never lands on a closed day; its month stays its invoice date, for the reports (ADR-066).
 */
export async function postSalaryMonth(
  tx: Tx,
  { institutionId, createdBy, month, what, gross, recovered }: By & { month: string; what: string; gross: number; recovered: Open[] }, // prettier-ignore
  today: string,
): Promise<string | null> {
  const b = await openBooks(tx, institutionId);
  if (!b || today < b.goLive) return null;
  const own = [[today, monthEnd(month)].sort()[0], b.goLive].sort()[1];
  const allTaken = recovered.reduce((sum, o) => sum + o.fils, 0) >= gross;
  const { date: entryDate, late } = countsOn(own, today, allTaken ? b.closedTo : null);
  const entryId = await postEntry(
    tx,
    { institutionId, kind: "salary", entryDate, late, invoiceDate: late ? own : null, what, createdBy },
    salary(gross, recovered, { opens: { key: "salaries_to_pay", what } }),
  );
  return itemOf(tx, entryId, "salaries_to_pay");
}

/**
 * More was paid than was due when somebody left, inside a month already paid: they owe it, and the salaries cost that
 * much less (DR-62). Nothing before the books started: HR still shows it on the last salary.
 */
export async function postOverpaid(
  tx: Tx,
  { institutionId, createdBy, partyId, fils, date }: By & { partyId: string; fils: number; date: string },
): Promise<void> {
  const b = await openBooks(tx, institutionId);
  if (!b || date < b.goLive) return;
  const what = "Salary paid beyond the last day";
  const { date: entryDate, late } = countsOn(date, date, b.closedTo); // tomorrow, when today is closed
  await postEntry(
    tx,
    { institutionId, kind: "salary", entryDate, late, invoiceDate: late ? date : null, what, partyId, createdBy },
    move({ key: "salary" }, { opens: { key: "people_owe", what, partyId } }, fils),
  );
}

/**
 * The same marked Paid: `from` is where the money left, `owed` what was owed and goes down, as much in all. No expense,
 * it was counted at Finalize.
 */
export async function paySalaries(
  tx: Tx,
  { institutionId, createdBy, owed, what, date, from }: By & { owed: Line[]; what: string; date: string; from: Line[] },
): Promise<void> {
  await postEntry(tx, { institutionId, kind: "salary_paid", entryDate: date, what, createdBy }, [
    ...owed,
    ...opposite(from),
  ]);
}
