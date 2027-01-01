// VAT to settle with the government (§2.5 point 9): what each closed month still holds, and what settled the others.
import { eq, sql } from "drizzle-orm";
import type { VatMonth } from "@/lib/books/forms";
import type { VatState } from "@/lib/books/reports";
import type { Db, Tx } from "@/lib/db/client";
import { books } from "@/lib/db/schema";
import { INVOICED } from "./counted";
import { firstOpenMonth } from "./month";

/** The entry `e` settles VAT, or takes back one that did: what it moves belongs to the months it names, not to its own. */
export const SETTLES = sql`exists (select 1 from book_entry o
  where o.id = coalesce(e.reverses_id, e.id) and o.kind::text in ('vat_paid', 'vat_refunded'))`;

/**
 * The closed months no payment or refund has settled, the oldest first, with everything their entries put in VAT owed
 * and VAT to reclaim by its invoice date: the first one with what the books opened with. A closed month takes nothing new,
 * so the figures stand.
 */
export async function unsettledVat(q: Db | Tx, institutionId: string): Promise<{ months: VatMonth[]; open: string }> {
  const [b] = await q.select({ goLive: books.goLive }).from(books).where(eq(books.institutionId, institutionId));
  if (!b) return { months: [], open: "" };
  const open = await firstOpenMonth(q, institutionId, b.goLive);
  const rows = await q.execute<{ month: string; owed: string; reclaim: string }>(sql`
    select to_char(c.month, 'YYYY-MM') as month,
      coalesce(-sum(l.amount_fils) filter (where a.key = 'vat_owed'), 0) as owed,
      coalesce(sum(l.amount_fils) filter (where a.key = 'vat_reclaim'), 0) as reclaim
    from month_close c
      left join book_entry e on e.institution_id = c.institution_id and not ${SETTLES}
        and ${INVOICED} >= c.month and ${INVOICED} < c.month + interval '1 month'
      left join book_line l on l.entry_id = e.id
      left join book_account a on a.id = l.account_id
    where c.institution_id = ${institutionId} and not exists (
      select 1 from vat_settled_month s
      where s.institution_id = c.institution_id and s.month = c.month and s.freed_by is null)
    group by c.month order by c.month`);
  return { months: rows.map((r) => ({ month: r.month, owed: Number(r.owed), reclaim: Number(r.reclaim) })), open };
}

/** Every closed month of the institutions, with the entry that settled it and its day, or nothing yet. */
export async function vatStates(q: Db | Tx, institutionIds: string[]): Promise<VatState[]> {
  if (!institutionIds.length) return [];
  const ids = sql.join(
    institutionIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  return q.execute<VatState>(sql`
    select c.institution_id as "institutionId", to_char(c.month, 'YYYY-MM') as month, e.kind, e.entry_date as "on"
    from month_close c
      left join vat_settled_month s on s.institution_id = c.institution_id and s.month = c.month and s.freed_by is null
      left join book_entry e on e.id = s.entry_id
    where c.institution_id in (${ids}) order by c.month`);
}
