// What the Accounts dashboard (A1) shows besides its sheet: the tasks of each institution, and what stood open.
import { sql } from "drizzle-orm";
import { byMonth, lateFirst, tasksOf, type Task } from "@/lib/books/dashboard";
import { periodsOf } from "@/lib/books/period";
import type { Db, Tx } from "@/lib/db/client";
import { advancesToPay, salariesToPay } from "@/lib/db/hr/salaries";
import { firstBusyDay, firstOpenDay, waitingCounts } from "./day";
import { enteredByOther } from "./entries";
import { banksOf, firstOpenMonth } from "./month";
import { owedItems } from "./owed";
import { resultSums, sumsOf } from "./reports";
import type { Started } from "./scope";
import { onItsWay } from "./waiting";

/** What waits for somebody in each of these books, each of which has started by `today`. */
export async function tasks(q: Db | Tx, of: Started[], today: string): Promise<(Task & { institution: string })[]> {
  const each = await Promise.all(
    of.map(async (i) => {
      const [{ waiting, toCheck }, to, by, banks, openMonth, openDay, counts, advances, salaries, entered] =
        await Promise.all([
          onItsWay(q, i.id),
          owedItems(q, i.id, "owed_to"),
          owedItems(q, i.id, "owed_by"),
          banksOf(q, i.id),
          firstOpenMonth(q, i.id, i.goLive),
          firstOpenDay(q, i.id, i.goLive).then((open) => firstBusyDay(q, i.id, open, today)),
          waitingCounts(q, i.id),
          advancesToPay(q, i.id),
          salariesToPay(q, i.id, today),
          enteredByOther(q, i.id),
        ]);
      const pending = { waiting, toCheck, counts, advances, salaries, openDay, openMonth, banks, entered };
      const list = tasksOf({ institutionId: i.id, ...pending, owed: [...to, ...by] }, today);
      return list.map((t) => ({ ...t, institution: i.name }));
    }),
  );
  return lateFirst(each.flat());
}

/** What stands under the sheet, as it was on its last day; the chart is the whole financial year that day is in. */
export async function underSheet(q: Db | Tx, of: Started, on: string, today: string) {
  const { goLive, yearMonth } = of;
  const year = periodsOf("year", { today, goLive, yearMonth, years: [] }).findLast((y) => y.from <= on)!;
  const [receivables, payables, vat, sums] = await Promise.all([
    owedItems(q, of.id, "owed_to", on),
    owedItems(q, of.id, "owed_by", on),
    sumsOf(q, [of], { to: on, only: sql`a.key in ('vat_owed', 'vat_reclaim')` }),
    resultSums(q, [of], { from: year.from, to: year.to, basis: "payment" }),
  ]);
  const held = (key: string) => vat.filter((s) => s.key === key).reduce((t, s) => t + s.fils, 0);
  return {
    receivables,
    payables,
    /** What no return has settled yet, the month still open with it. */
    vat: { payable: 0 - held("vat_owed"), receivable: held("vat_reclaim") },
    year,
    months: byMonth(sums, year.from, year.to),
  };
}
