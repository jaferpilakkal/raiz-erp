// What HR posts in the books (remaining-portals §2.6), called inside HR's own transactions as Fee collection calls
// `fees`: an advance paid out, a month's salaries finalized, the same paid. HR's workflow has authorized the actor.
import { and, eq } from "drizzle-orm";
import { monthEnd } from "@/lib/books/dates";
import { entry, move, salary, type Open, type Place } from "@/lib/books/rules";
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
  { institutionId, createdBy, partyId, fils, from, date }: By & { partyId: string; fils: number; from: string; date: string }, // prettier-ignore
): Promise<string | null> {
  const b = await openBooks(tx, institutionId);
  if (!b || date < b.goLive) return null;
  const what = "Salary advance";
  const entryId = await postEntry(
    tx,
    { institutionId, kind: "advance", entryDate: date, what, partyId, createdBy },
    move({ account: from }, { opens: { key: "people_owe", what, partyId } }, fils),
  );
  return itemOf(tx, entryId, "people_owe");
}

/**
 * A month's salaries finalized, or one person's last salary: an expense of the month worked, dated today or on that
 * month's last day once it is over. `gross` is before advances come off, `recovered` what comes off each of them.
 * Returns the Salaries to pay it leaves; null when advances took all of it, and for a month before the books started,
 * which the opening balances hold.
 */
export async function postSalaryMonth(
  tx: Tx,
  { institutionId, createdBy, month, what, gross, recovered }: By & { month: string; what: string; gross: number; recovered: Open[] }, // prettier-ignore
  today: string,
): Promise<string | null> {
  const last = monthEnd(month);
  const entryDate = today < last ? today : last;
  const b = await openBooks(tx, institutionId);
  if (!b || entryDate < b.goLive) return null;
  const entryId = await postEntry(
    tx,
    { institutionId, kind: "salary", entryDate, what, createdBy },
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
  await postEntry(
    tx,
    { institutionId, kind: "salary", entryDate: date, what, partyId, createdBy },
    move({ key: "salary" }, { opens: { key: "people_owe", what, partyId } }, fils),
  );
}

/** The same marked Paid: what was owed goes down with each account HR picks. No expense, it was counted at Finalize. */
export async function paySalaries(
  tx: Tx,
  { institutionId, createdBy, item, what, date, from }: By & { item: string; what: string; date: string; from: { account: string; fils: number }[] }, // prettier-ignore
): Promise<void> {
  const total = from.reduce((sum, f) => sum + f.fils, 0);
  await postEntry(
    tx,
    { institutionId, kind: "salary_paid", entryDate: date, what, createdBy },
    entry([{ item }, total], ...from.map((f): [Place, number] => [{ account: f.account }, -f.fils])),
  );
}
