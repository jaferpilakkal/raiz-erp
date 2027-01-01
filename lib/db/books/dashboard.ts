// What the Accounts dashboard (A1) shows: each institution's open items and days, and what both its years' sums say.
import { sql } from "drizzle-orm";
import { lateFirst, needsAction, owedByKind, resultByMonth, resultOf, type WithoutVat } from "@/lib/books/dashboard"; // prettier-ignore
import { yearStart } from "@/lib/books/dates";
import { oldest, WAITING_KEYS } from "@/lib/books/waiting";
import type { Db, Tx } from "@/lib/db/client";
import { advancesToPay, salariesToPay } from "@/lib/db/hr/salaries";
import { firstBusyDay, firstOpenDay, waitingCounts } from "./day";
import { enteredByOther } from "./entries";
import { banksOf, firstOpenMonth } from "./month";
import { moneyAccounts, owedItems } from "./owed";
import { resultSums, sumsOf } from "./reports";
import type { Started } from "./scope";
import { onItsWay } from "./waiting";

/** One institution's, or several together; each has started by `today`. `without`: which figures leave the VAT out. */
export async function accountsDashboard(q: Db | Tx, of: Started[], today: string, without?: WithoutVat) {
  // each institution's own year so far, from its own first day at the earliest
  const own = of.map((i) => ({ i, from: [yearStart(today, i.yearMonth), i.goLive].sort()[1] }));
  const since = own.map((o) => o.from).sort()[0];
  const [year, day, vat, each] = await Promise.all([
    Promise.all(own.map(({ i, from }) => resultSums(q, [i], { from, to: today, basis: "payment" }))).then((sums) =>
      sums.flat(),
    ),
    resultSums(q, of, { from: today, to: today, basis: "payment" }),
    sumsOf(q, of, { to: today, only: sql`a.key in ('vat_owed', 'vat_reclaim')` }),
    Promise.all(
      of.map(async (i) => {
        const [
          { waiting, toCheck, names },
          to,
          by,
          money,
          banks,
          openMonth,
          open,
          counts,
          advances,
          salaries,
          entered,
        ] = await Promise.all([
          // prettier-ignore
          onItsWay(q, i.id),
          owedItems(q, i.id, "owed_to"),
          owedItems(q, i.id, "owed_by"),
          moneyAccounts(q, i.id, today),
          banksOf(q, i.id),
          firstOpenMonth(q, i.id, i.goLive),
          firstOpenDay(q, i.id, i.goLive),
          waitingCounts(q, i.id),
          advancesToPay(q, i.id),
          salariesToPay(q, i.id, today),
          enteredByOther(q, i.id),
        ]);
        const busy = await firstBusyDay(q, i.id, open, today);
        const pending = {
          institutionId: i.id,
          waiting,
          toCheck,
          counts,
          advances,
          salaries,
          owed: [...to, ...by],
          openMonth,
          banks,
          entered,
        };
        const openDay = busy === today ? null : busy; // today is closed in the evening
        return {
          ...{ waiting, names, owed: pending.owed },
          actions: needsAction({ ...pending, openDay }, names, today).map((a) => ({
            ...a,
            institution: i.name,
          })),
          money: money.map((m) => ({ id: m.id, name: m.name, type: m.type, institution: i.name, fils: m.now })),
        };
      }),
    ),
  ]);
  const together = of.length > 1;
  const owed = each.flatMap((e) => e.owed);
  const held = (key: string) => vat.filter((s) => s.key === key).reduce((t, s) => t + s.fils, 0);
  return {
    since,
    actions: lateFirst(each.flatMap((e) => e.actions)),
    money: each.flatMap((e) => e.money),
    waiting: WAITING_KEYS.map((key) => ({
      key,
      name: each[0].names[key]!,
      ...oldest(
        each.flatMap((e) => e.waiting).filter((w) => w.key === key),
        today,
      ),
    })),
    /** VAT no return has settled yet, the month still open with it. */
    vat: { owed: 0 - held("vat_owed"), reclaim: held("vat_reclaim") },
    today: resultOf(day, without),
    month: resultOf(year.filter((s) => s.month === today.slice(0, 7)), without), // prettier-ignore
    year: resultOf(year, without),
    months: resultByMonth(year, since, today, without),
    owedTo: owedByKind(owed, "to", together),
    owedBy: owedByKind(owed, "by", together),
  };
}
