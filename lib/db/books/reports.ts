// The reports (A9): the books' lines summed by account and month, and the maths of lib/books/reports on them.
import { and, between, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { balanceSheet, profitAndLoss, trialBalance, vatSummary, type Report, type Sum, type Tick } from "@/lib/books/reports"; // prettier-ignore
import type { Db, Tx } from "@/lib/db/client";
import { bookAccount, dayClose, dayCloseBox, institution, userProfile } from "@/lib/db/schema";
import type { ReportQuery } from "@/lib/validators/books";
import { vatTick } from "./entries";
import { SETTLES, vatStates } from "./vat";

type Of = { id: string; name: string; goLive?: string };
const idsOf = (of: Of[]) =>
  sql.join(
    of.map((i) => sql`${i.id}::uuid`),
    sql`, `,
  );

/** What each account's lines come to, month by month, up to a day and from another one when it is given. */
export async function sumsOf(
  q: Db | Tx,
  of: Of[],
  { from, to, only = sql`true` }: { from?: string; to: string; only?: SQL },
): Promise<Sum[]> {
  const rows = await q.execute<Omit<Sum, "fils"> & { fils: string }>(sql`
    select a.institution_id as "institutionId", a.key, a.name, a.type, a.sort,
      to_char(e.entry_date, 'YYYY-MM') as month, sum(l.amount_fils) as fils
    from book_line l join book_entry e on e.id = l.entry_id join book_account a on a.id = l.account_id
    where a.institution_id in (${idsOf(of)}) and e.entry_date <= ${to}
      ${from ? sql`and e.entry_date >= ${from}` : sql``} and ${only}
    group by a.id, month`);
  return rows.map((r) => ({ ...r, fils: Number(r.fils) }));
}

/**
 * Income and expenses by category and month, each with the VAT its entries put in VAT owed and VAT to reclaim: an entry's
 * VAT goes with its one category (a fee's with Fees, a refund's with Refund). An adjustment entry over several
 * categories does not say whose its VAT is, so that stands on a line of its own. What settles VAT with the government
 * is marked, all of it with the VAT difference; a cash difference that stood in for its money stays a cash difference.
 */
export async function resultSums(
  q: Db | Tx,
  of: Of[],
  { from, to, tick }: { from: string; to: string; tick?: Tick },
): Promise<Sum[]> {
  const rows = await q.execute<Omit<Sum, "fils" | "vat"> & { fils: string; vat: string }>(sql`
    with line as (
      select l.entry_id, l.account_id, l.amount_fils as fils, a.key, a.type, to_char(e.entry_date, 'YYYY-MM') as month,
        (select o.kind::text from book_entry o where o.id = coalesce(e.reverses_id, e.id)
          and o.kind in ('vat_paid', 'vat_refunded')) as settled
      from book_entry e join book_line l on l.entry_id = e.id join book_account a on a.id = l.account_id
      where e.institution_id in (${idsOf(of)}) and e.entry_date between ${from} and ${to}
        and ${tick ? vatTick(tick, sql`e.id`, sql`e.reverses_id`) : sql`true`}
    ), category as (
      select entry_id, min(account_id::text)::uuid as account_id, count(distinct account_id) > 1 as several
      from line where type in ('income', 'expense') and settled is null group by entry_id
    ), counted as (
      select account_id, month, case when key = 'vat_difference' then settled end as settled, false as apart, fils, 0 as vat
      from line where type in ('income', 'expense')
      union all
      select case when c.several then l.account_id else c.account_id end, l.month, null, c.several, 0, l.fils
      from line l join category c on c.entry_id = l.entry_id where l.key in ('vat_owed', 'vat_reclaim')
      union all
      select d.id, l.month, l.settled, false, 0, l.fils
      from line l join book_account v on v.id = l.account_id
        join book_account d on d.institution_id = v.institution_id and d.key = 'vat_difference'
      where l.settled is not null and l.key in ('vat_owed', 'vat_reclaim')
    )
    select a.institution_id as "institutionId", a.key, c.month, c.settled, sum(c.fils) as fils, sum(c.vat) as vat,
      case when c.apart then 'VAT on adjustment entries' else a.name end as name,
      case when not c.apart then a.type::text when a.key = 'vat_owed' then 'income' else 'expense' end as type,
      case when c.apart then 9999 else a.sort end as sort
    from counted c join book_account a on a.id = c.account_id
    group by a.id, c.apart, c.settled, c.month`);
  return rows.map((r) => ({ ...r, fils: Number(r.fils), vat: Number(r.vat) }));
}

/** VAT as it came about: not what the books opened with, nor what settled it or an adjustment paid of it to the government. */
const VAT = sql`a.key in ('vat_owed', 'vat_reclaim') and not ${SETTLES} and not exists (
  select 1 from book_entry o where o.id = coalesce(e.reverses_id, e.id) and (o.kind = 'opening' or (
    o.kind = 'adjustment' and exists (
      select 1 from book_line m join book_account ma on ma.id = m.account_id
      where m.entry_id = o.id and ma.type in ('cash', 'bank', 'petty_cash')))))`;

/** A report of one institution's books, or of several together (the super admin). */
export async function reportOf(
  q: Db | Tx,
  report: Exclude<ReportQuery["report"], "day-close-history">,
  of: Of[],
  { from, to, on, withoutVat, tick }: ReportQuery,
): Promise<Report> {
  if (report === "profit-and-loss")
    return profitAndLoss(await resultSums(q, of, { from, to, tick }), from, to, { withoutVat, onlyExpenses: !!tick });
  if (report === "vat-summary") {
    const ids = of.map((i) => i.id);
    const [sums, states] = await Promise.all([sumsOf(q, of, { from, to, only: VAT }), vatStates(q, ids)]);
    return vatSummary(sums, from, to, states, of);
  }
  const sums = await sumsOf(q, of, { to: on });
  return report === "trial-balance" ? trialBalance(sums, on, of.length > 1) : balanceSheet(sums, on, of);
}

export type ClosedDay = {
  id: string;
  institution: string;
  day: string;
  closedBy: string;
  /** Each box that held more or less than it should have. */
  differences: { box: string; fils: number; reason: string | null }[];
};
/** Every day closed, the newest first, with what each box was short or over. */
export async function closedDays(q: Db | Tx, of: Of[], { from, to }: ReportQuery): Promise<ClosedDay[]> {
  const ids = of.map((i) => i.id);
  const days = await q
    .select({ id: dayClose.id, institution: institution.name, day: dayClose.day, closedBy: userProfile.fullName })
    .from(dayClose)
    .innerJoin(institution, eq(institution.id, dayClose.institutionId))
    .innerJoin(userProfile, eq(userProfile.userId, dayClose.closedBy))
    .where(and(inArray(dayClose.institutionId, ids), between(dayClose.day, from, to)))
    .orderBy(desc(dayClose.day), institution.name);
  const boxes = await q
    .select({
      dayId: dayCloseBox.dayCloseId,
      box: bookAccount.name,
      fils: sql<string>`${dayCloseBox.countedFils} - ${dayCloseBox.expectedFils}`,
      reason: dayCloseBox.reason,
    })
    .from(dayCloseBox)
    .innerJoin(bookAccount, eq(bookAccount.id, dayCloseBox.accountId))
    .where(and(inArray(dayCloseBox.institutionId, ids), sql`${dayCloseBox.countedFils} <> ${dayCloseBox.expectedFils}`))
    .orderBy(bookAccount.sort, bookAccount.createdAt);
  return days.map((d) => ({
    ...d,
    differences: boxes
      .filter((b) => b.dayId === d.id)
      .map(({ box, fils, reason }) => ({ box, fils: Number(fils), reason })),
  }));
}
