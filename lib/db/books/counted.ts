// Income and expenses out of the books' lines, by either of their two dates (design README §3). The sheets, the
// dashboard and the profit and loss all read this one fragment, so they cannot differ.
import { sql, type SQL } from "drizzle-orm";
import type { Basis, ReportOf, Tick } from "@/lib/books/reports";
import { vatTick } from "./entries";

/** The day the entry `e` counts on by invoice date; one without an invoice counts on its own. */
export const INVOICED = sql`coalesce(e.invoice_counts_on, e.entry_date)`;
/** The account `a` holds money, or stands for it while it is on its way. */
export const MONEY = sql`a.type in ('cash', 'bank', 'petty_cash', 'waiting', 'to_check')`;
/** The open item `id` is the school's money in somebody's hand: Give money to a person opened it. */
export const inHand = (id: SQL) => sql`exists (
  select 1 from book_line g join book_entry t on t.id = g.entry_id where g.item_id = ${id} and t.kind = 'to_person')`;
/** An entry of this kind is the opening list, or takes one back: what the books began with, whatever day it was typed. */
export const opens = (kind: SQL, reverses: SQL) =>
  sql`coalesce((select o.kind from book_entry o where o.id = ${reverses}), ${kind}) = 'opening'`;
/** What is only owed until it is paid: the income or the expense it stands for counts with the money. */
const WAITS = sql`a.key in ('bills', 'customers', 'owe_people', 'salaries_to_pay', 'owe_other')`;

export const idsOf = (of: ReportOf[]) =>
  sql.join(
    of.map((i) => sql`${i.id}::uuid`),
    sql`, `,
  );

/** Each line on its entry's own day. */
const asEntered = (of: ReportOf[], day: SQL, { from, to, tick }: { from: string; to: string; tick?: Tick }) => sql`
  select e.id as entry_id, e.id as source_id, ${day} as day, l.account_id, l.amount_fils as fils
  from book_entry e join book_line l on l.entry_id = e.id
  where e.institution_id in (${idsOf(of)}) and ${day} between ${from} and ${to}
    and ${tick ? vatTick(tick, sql`e.id`, sql`e.reverses_id`) : sql`true`}`;

/**
 * What a bill, income to collect, an expense of somebody's own money and a month's salaries stand for counts as they
 * are paid, a part payment in proportion. Each line on such an open item is replaced by a share of the lines of the
 * entry that started it, its `source_id`: the first takes out what was not paid at once, the next bring it back. The
 * shares come from what was open before and after the line, in the order the lines were recorded and not by their
 * dates, so no later entry changes a day already printed, and nothing is left over once all is paid. What the opening
 * list holds has no such entry: it counts as what it is (`start`).
 */
const asPaid = (of: ReportOf[], o: { from: string; to: string; tick?: Tick }) => sql`
  step as (
    select l.item_id, l.entry_id, l.id as line, e.entry_date as day, coalesce(u.kind, e.kind) = 'opening' as opens, l.account_id,
      l.amount_fils as fils, first_value(l.entry_id) over posted as source_id, first_value(l.amount_fils) over posted as whole,
      sum(l.amount_fils) over (posted rows unbounded preceding) as after
    from book_line l join book_entry e on e.id = l.entry_id join book_item i on i.id = l.item_id
      left join book_entry u on u.id = e.reverses_id
    where l.item_id in (
      select l.item_id from book_entry e join book_line l on l.entry_id = e.id join book_account a on a.id = l.account_id
      where e.institution_id in (${idsOf(of)}) and e.entry_date between ${o.from} and ${o.to} and ${WAITS})
    window posted as (partition by l.item_id order by e.created_at, sign(l.amount_fils) <> i.side, e.id, l.id)
  ), content as (
    select s.item_id, s.whole, l.account_id, l.id, sum(l.amount_fils) over (of_it rows unbounded preceding) as upto,
      sum(l.amount_fils) over (partition by s.item_id) as sum
    from (select distinct item_id, source_id, whole from step) s
      join book_entry e on e.id = s.source_id and e.kind <> 'opening'
      join book_line l on l.entry_id = e.id and l.item_id is distinct from s.item_id
      join book_account a on a.id = l.account_id
    where not (${MONEY}) and not (a.key is not distinct from 'people_owe' and ${inHand(sql`l.item_id`)})
    window of_it as (partition by s.item_id order by l.id)
  ), share as ( -- what waits of the content up to each of its lines
    select item_id, account_id, id, round(upto * -whole / sum) as upto from content where sum <> 0
  ), part as (
    select s.entry_id, s.line, s.source_id, s.day, c.account_id, c.item_id, c.id,
      round(c.upto * (s.after - s.fils) / s.whole) - round(c.upto * s.after / s.whole) as upto
    from step s join share c on c.item_id = s.item_id where s.day between ${o.from} and ${o.to}
  ), line as (
    select *, false as start from (${asEntered(of, sql`e.entry_date`, o)}) own
    union all
    select entry_id, source_id, day, account_id,
      upto - coalesce(lag(upto) over (partition by item_id, line order by id), 0), false
    from part where ${o.tick ? vatTick(o.tick, sql`source_id`, sql`null::uuid`) : sql`true`}
    ${
      o.tick
        ? sql`` // the opening list has no VAT tick
        : sql`union all
    select s.entry_id, s.source_id, s.day, coalesce(w.id, a.id), s.fils, w.id is null
    from step s join book_entry e on e.id = s.source_id and e.kind = 'opening' join book_account a on a.id = s.account_id
      left join book_account w on a.key = 'salaries_to_pay' and w.key = 'salary' and w.institution_id = a.institution_id
    where not s.opens and s.day between ${o.from} and ${o.to}
    union all -- salaries of a month the opening list did not hold
    select e.id, e.id, e.entry_date, w.id, l.amount_fils, false
    from book_entry e join book_line l on l.entry_id = e.id
      join book_account a on a.id = l.account_id and a.key = 'opening'
      join book_account w on w.institution_id = a.institution_id and w.key = 'salary'
      left join book_entry u on u.id = e.reverses_id
    where e.institution_id in (${idsOf(of)}) and e.entry_date between ${o.from} and ${o.to}
      and coalesce(u.kind, e.kind) = 'salary_paid'`
    }
  )`;

/**
 * Table expressions that end in `counted`: each entry's income (minus) and expenses (plus) by category, with the VAT
 * that goes with them. An entry's VAT goes with its one category (a fee's with Fees, a refund's with Refund). An
 * adjustment entry over several categories does not say whose its VAT is, so that stands `apart`. What settles VAT with
 * the government is `settled`, all of it with the VAT difference; a cash difference that stood in for its money stays a
 * cash difference.
 */
export function counted(of: ReportOf[], o: { from: string; to: string; basis: Basis; tick?: Tick }): SQL {
  return sql`${o.basis === "payment" ? asPaid(of, o) : sql`line as (select *, false as start from (${asEntered(of, INVOICED, o)}) own)`}
  , worth as (
    select n.*, a.key, a.type, a.institution_id, (select v.kind::text from book_entry e join book_entry v on v.id = coalesce(e.reverses_id, e.id)
      where e.id = n.entry_id and v.kind in ('vat_paid', 'vat_refunded')) as settled
    from line n join book_account a on a.id = n.account_id
    where n.fils <> 0 and (n.start or a.type in ('income', 'expense') or a.key in ('vat_owed', 'vat_reclaim'))
  ), category as ( -- a cash difference standing in for money is no category of its own
    select source_id, min(account_id::text)::uuid as account_id, count(distinct account_id) > 1 as several
    from (
      select l.entry_id as source_id, l.account_id, a.key is not distinct from 'cash_over_short' as difference,
        bool_or(a.key is distinct from 'cash_over_short') over (partition by l.entry_id) as others
      from book_line l join book_account a on a.id = l.account_id and a.type in ('income', 'expense')
      where l.entry_id in (select source_id from worth where settled is null)
    ) c where not (difference and others) group by source_id
  ), counted as (
    select entry_id, source_id, day, account_id, case when start then case key when 'customers' then 'income' else 'expense' end
        else type::text end as type,
      case when key = 'vat_difference' then settled end as settled, false as apart, start, fils, 0 as vat
    from worth where start or type in ('income', 'expense')
    union all
    select n.entry_id, n.source_id, n.day, case when c.several then n.account_id else c.account_id end,
      case when c.several then case n.key when 'vat_owed' then 'income' else 'expense' end else a.type::text end,
      null, c.several, false, 0, n.fils
    from worth n join category c on c.source_id = n.source_id join book_account a on a.id = c.account_id
    where n.key in ('vat_owed', 'vat_reclaim')
    union all
    select n.entry_id, n.source_id, n.day, d.id, d.type::text, n.settled, false, false, 0, n.fils
    from worth n join book_account d on d.institution_id = n.institution_id and d.key = 'vat_difference'
    where n.settled is not null and n.key in ('vat_owed', 'vat_reclaim')
  )`;
}
