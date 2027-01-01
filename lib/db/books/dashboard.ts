// What the Accounts dashboard (A1) shows besides its sheet: the tasks of each institution, and what stood open.
import { sql } from "drizzle-orm";
import { byMonth, lateFirst, tasksOf, type Task } from "@/lib/books/dashboard";
import type { AuthUser } from "@/lib/authz";
import { periodOf, periodsOf, type By } from "@/lib/books/period";
import { db, type Db, type Tx } from "@/lib/db/client";
import { advancesToPay, salariesToPay } from "@/lib/db/hr/salaries";
import { yearsOf } from "@/lib/db/years";
import { formatYear } from "@/lib/format";
import { firstBusyDay, firstOpenDay, waitingCounts } from "./day";
import { enteredByOther } from "./entries";
import { banksOf, firstOpenMonth } from "./month";
import { owedItems } from "./owed";
import { feesDue } from "./fees-due";
import { resultSums, sumsOf } from "./reports";
import type { Started } from "./scope";
import { balances, sheet, transactions } from "./sheet";
import { pendingOf } from "./waiting";

/** What waits for somebody in each of these books, each of which has started by `today`. */
export async function tasks(q: Db | Tx, of: Started[], today: string): Promise<(Task & { institution: string })[]> {
  const each = await Promise.all(
    of.map(async (i) => {
      const [{ waiting, toCheck }, to, by, banks, openMonth, openDay, counts, advances, salaries, entered] =
        await Promise.all([
          pendingOf(q, i.id),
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

/** One institution's sheet of the time asked for, with what the screen and its print show of it. */
export async function sheetView(user: AuthUser, of: Started, asked: { by: By; on?: string }, today: string) {
  const academic = await yearsOf([of.id]);
  const calendar = { ...of, today, years: academic.map((y) => ({ ...y, label: formatYear(y.label) })) };
  const period = periodOf(asked.by, asked.on, calendar);
  const school = academic.findLast((y) => y.startDate <= period.to) ?? academic[0];
  const [s, listed, parts, fees] = await Promise.all([
    sheet(db(), of, period),
    period.by === "day" ? transactions(db(), of, period.key) : [],
    balances(db(), of.id, period.to),
    school ? feesDue(user, of.id, school.id, period.to) : null,
  ]);
  return { calendar, period, sheet: s, listed, parts, fees };
}
