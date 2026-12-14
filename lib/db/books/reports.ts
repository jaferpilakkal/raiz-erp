// The reports (A9): the books' lines summed by account and month, and the maths of lib/books/reports on them.
import { and, between, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { balanceSheet, profitAndLoss, trialBalance, vatSummary, type Report, type Sum } from "@/lib/books/reports";
import type { Db, Tx } from "@/lib/db/client";
import { bookAccount, dayClose, dayCloseBox, institution, userProfile } from "@/lib/db/schema";
import type { ReportQuery } from "@/lib/validators/books";

type Of = { id: string; name: string };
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

export const COUNTS = sql`a.type in ('income', 'expense')`;
/** VAT as it came about: not what the books opened with, nor what an adjustment paid of it to the government. */
const VAT = sql`a.key in ('vat_owed', 'vat_reclaim') and not exists (
  select 1 from book_entry o where o.id = coalesce(e.reverses_id, e.id) and (o.kind = 'opening' or (
    o.kind = 'adjustment' and exists (
      select 1 from book_line m join book_account ma on ma.id = m.account_id
      where m.entry_id = o.id and ma.type in ('cash', 'bank', 'petty_cash')))))`;

/** A report of one institution's books, or of several together (the super admin). */
export async function reportOf(
  q: Db | Tx,
  report: Exclude<ReportQuery["report"], "day-close-history">,
  of: Of[],
  { from, to, on }: ReportQuery,
): Promise<Report> {
  if (report === "profit-and-loss") return profitAndLoss(await sumsOf(q, of, { from, to, only: COUNTS }), from, to);
  if (report === "vat-summary") return vatSummary(await sumsOf(q, of, { from, to, only: VAT }), from, to);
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
