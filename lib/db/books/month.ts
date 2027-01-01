// The end of a month (A8): each bank account matched to its statement, and whether the month can be closed.
import { and, eq, max, sql } from "drizzle-orm";
import { daysBetween, monthEnd, nextDay, nextMonth } from "@/lib/books/dates";
import type { EntryKind } from "@/lib/books/kinds";
import type { Db, Tx } from "@/lib/db/client";
import { salariesIn } from "@/lib/db/hr/salaries";
import { bankMatch, monthClose, userProfile } from "@/lib/db/schema";
import { firstBusyDay, firstOpenDay } from "./day";
import { entriesList } from "./entries";

// What was in the bank when Accounts started counts as ticked: the opening list, and the one it replaced with its reversal.
const OPENING = sql`(e.kind = 'opening' or exists (
  select 1 from book_entry o where o.id = e.reverses_id and o.kind = 'opening'))`;
/**
 * The day from which a statement may show a line: its own, or the day a fee was received or a refund given, when it
 * counts later here: recorded late (decision 4), or its account chosen afterwards. A cancel has its own day.
 */
const SHOWN = sql`least(e.entry_date,
  (select p.received_on from payment p where p.id = e.payment_id and e.kind <> 'fee_cancel'),
  (select r.refunded_on from refund r where r.id = e.refund_id))`;

export type Bank = { id: string; name: string; matchedTo: string | null; next: string | null };
/**
 * Every bank account: the last month matched, and the next one to match. `next` is null while nothing is in it yet, and
 * once each line of a switched-off account is in a finished match. A match never starts in a month that is closed: what
 * only that statement has could no longer be entered.
 */
export async function banksOf(q: Db | Tx, institutionId: string): Promise<Bank[]> {
  const rows = await q.execute<{
    id: string;
    name: string;
    isActive: boolean;
    matchedTo: string | null;
    first: string | null;
    open: boolean | null;
  }>(sql`
    select a.id, a.name, a.is_active as "isActive",
      (select to_char(max(m.month), 'YYYY-MM') from bank_match m
        where m.account_id = a.id and m.finished_at is not null) as "matchedTo",
      to_char(d.first, 'YYYY-MM') as first, d.open
    from book_account a left join lateral (
        select greatest(min(${SHOWN}), (select max(c.month) + interval '1 month' from month_close c
            where c.institution_id = a.institution_id)) as first,
          bool_or(not ${OPENING} and not exists (
            select 1 from bank_match_line t join bank_match m on m.id = t.match_id
            where t.line_id = l.id and m.finished_at is not null)) as open
        from book_line l join book_entry e on e.id = l.entry_id where l.account_id = a.id having count(*) > 0) d on true
    where a.institution_id = ${institutionId} and a.type = 'bank'
    order by a.sort, a.created_at`);
  return rows.map(({ first, open, isActive, ...b }) => ({
    ...b,
    next: isActive || open ? (b.matchedTo ? nextMonth(b.matchedTo) : first) : null,
  }));
}

/** What the lines ticked in the months before `month` come to, with what the bank held when Accounts started. */
export async function carriedTo(q: Db | Tx, accountId: string, month: string): Promise<number> {
  const [row] = await q.execute<{ fils: string | null }>(sql`
    select sum(l.amount_fils) as fils from book_line l join book_entry e on e.id = l.entry_id
    where l.account_id = ${accountId} and (${OPENING} or exists (
      select 1 from bank_match_line t join bank_match m on m.id = t.match_id
      where t.line_id = l.id and m.month < ${`${month}-01`}))`);
  return Number(row.fils ?? 0);
}

export type MatchLine = {
  id: string;
  entryId: string;
  date: string;
  kind: EntryKind;
  details: string[];
  fils: number;
  ticked: boolean;
  /** Counted after the month: what moved on a day already closed was entered later, and this statement may show it. */
  later: boolean;
};
/** One account and month: finished, the lines it holds; else every line the statement may show, the later ones last. */
export async function matchOf(q: Db | Tx, institutionId: string, accountId: string, month: string) {
  const [match] = await q
    .select({
      id: bankMatch.id,
      statement: bankMatch.statementFils,
      finishedAt: bankMatch.finishedAt,
      by: userProfile.fullName,
    })
    .from(bankMatch)
    .leftJoin(userProfile, eq(userProfile.userId, bankMatch.finishedBy))
    .where(
      and(
        eq(bankMatch.institutionId, institutionId),
        eq(bankMatch.accountId, accountId),
        eq(bankMatch.month, `${month}-01`),
      ),
    );
  const finished = match?.finishedAt ? { by: match.by!, at: match.finishedAt, statement: match.statement! } : null;
  const [carried, found] = await Promise.all([
    carriedTo(q, accountId, month),
    q.execute<{ id: string; entryId: string; fils: string; ticked: boolean; later: boolean }>(sql`
      select l.id, l.entry_id as "entryId", l.amount_fils as fils, t.id is not null as ticked,
        ${SHOWN} > ${monthEnd(month)} as later
      from book_line l join book_entry e on e.id = l.entry_id left join bank_match_line t on t.line_id = l.id
      where l.institution_id = ${institutionId} and l.account_id = ${accountId}
        and ${
          finished
            ? sql`t.match_id = ${match.id}`
            : sql`not ${OPENING} and (t.id is null or t.match_id = ${match?.id ?? null})`
        }
      order by later, e.entry_date, e.created_at, l.id`),
  ]);
  const entries = found.length
    ? await entriesList(q, institutionId, { month: null, ids: [...new Set(found.map((l) => l.entryId))] })
    : [];
  const byId = new Map(entries.map((e) => [e.id, e]));
  const lines = found.map(({ fils, ...l }): MatchLine => {
    const { date, kind, details } = byId.get(l.entryId)!;
    return { ...l, date, kind, details, fils: Number(fils) };
  });
  return { carried, lines, finished };
}

/** The first month still open, from the go-live month on. */
export async function firstOpenMonth(q: Db | Tx, institutionId: string, goLive: string): Promise<string> {
  const [{ month }] = await q
    .select({ month: max(monthClose.month) })
    .from(monthClose)
    .where(eq(monthClose.institutionId, institutionId));
  return month ? nextMonth(month.slice(0, 7)) : goLive.slice(0, 7);
}

/** The next month to close and what it waits for (§2.9): its days, To check without a note, each bank account, the salaries. */
export async function monthToClose(q: Db | Tx, institutionId: string, goLive: string, today: string) {
  const month = await firstOpenMonth(q, institutionId, goLive);
  const from = goLive > `${month}-01` ? goLive : `${month}-01`;
  const to = monthEnd(month);
  const until = to < today ? to : today;
  const open = await firstOpenDay(q, institutionId, goLive);
  const [busy, [{ toCheck }], banks, salaries] = await Promise.all([
    open > until ? null : firstBusyDay(q, institutionId, open, until),
    q.execute<{ toCheck: number }>(sql`
      select count(*)::int as "toCheck" from (
        select i.id from book_item i join book_account a on a.id = i.account_id and a.key = 'to_check'
          join book_line l on l.item_id = i.id
        where i.institution_id = ${institutionId} and i.opened_on <= ${to} and nullif(trim(i.note), '') is null
        group by i.id having sum(l.amount_fils) <> 0) t`),
    banksOf(q, institutionId),
    salariesIn(q, institutionId, month, today),
  ]);
  const over = to < today; // its last day is still being counted until it ends (DR-34)
  const unmatched = banks.filter((b) => b.next && b.next <= month);
  return {
    month,
    over,
    /** The first day nobody has closed and somebody must; days with nothing to count close with the month. */
    openDay: busy,
    days: { closed: Math.max(daysBetween(from, busy ?? nextDay(until)) - 1, 0), of: daysBetween(from, to) },
    toCheck,
    unmatched,
    salaries,
    ready: over && !busy && !toCheck && !unmatched.length && salaries !== "open",
  };
}
export type MonthToClose = Awaited<ReturnType<typeof monthToClose>>;
