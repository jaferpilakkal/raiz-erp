// What is on its way to the bank, what nobody has placed yet, and where it can arrive (A5).
import { asc, eq, sql } from "drizzle-orm";
import type { Choices, MoneyOption } from "@/lib/books/forms";
import { WAITING, type Waiting, type WaitingKey } from "@/lib/books/waiting";
import type { Db, Tx } from "@/lib/db/client";
import { bookAccount } from "@/lib/db/schema";

/** `receipt`: the money of a payment or refund, which only its account choice may place. */
export type ToCheck = { item: string; day: string; what: string; note: string | null; fils: number; receipt: boolean };

export async function onItsWay(q: Db | Tx, institutionId: string) {
  const [open, accounts] = await Promise.all([
    q.execute<{
      item: string;
      key: string;
      day: string;
      no: string;
      reference: string | null;
      note: string | null;
      receipt: boolean;
      fils: string;
    }>(sql`
      select i.id as item, a.key, coalesce(p.received_on, i.opened_on)::text as day, i.what as no, i.reference, i.note,
        i.payment_id is not null or i.refund_id is not null as receipt,
        sum(l.amount_fils) as fils
      from book_item i join book_account a on a.id = i.account_id join book_line l on l.item_id = i.id
        left join payment p on p.id = i.payment_id and i.side = 1
      where i.institution_id = ${institutionId}
        and a.key in ('card_waiting', 'nomod_waiting', 'cheque_waiting', 'to_check')
      group by i.id, a.key, p.received_on having sum(l.amount_fils) <> 0
      order by 3, i.created_at, i.id`),
    q
      .select({
        id: bookAccount.id,
        key: bookAccount.key,
        type: bookAccount.type,
        name: bookAccount.name,
        isActive: bookAccount.isActive,
      })
      .from(bookAccount)
      .where(eq(bookAccount.institutionId, institutionId))
      .orderBy(asc(bookAccount.sort), asc(bookAccount.createdAt)),
  ]);
  const waiting: Waiting[] = [];
  const toCheck: ToCheck[] = [];
  for (const { note, key, receipt, ...w } of open) {
    const fils = Number(w.fils);
    if (key in WAITING) waiting.push({ ...w, key: key as WaitingKey, fils });
    else toCheck.push({ item: w.item, day: w.day, what: w.no, note, fils, receipt });
  }
  return {
    waiting,
    toCheck,
    names: Object.fromEntries(accounts.filter((a) => a.key).map((a) => [a.key, a.name])) as Choices["names"],
    /** Where a receipt's money can be. */
    places: accounts
      .filter((a) => (a.type === "cash" || a.type === "bank") && a.isActive)
      .map((a) => ({ value: a.id, label: a.name })),
    /** A bank, or money that arrived before anybody knew what it was. */
    into: [
      ...accounts.filter((a) => a.type === "bank" && a.isActive).map((a) => ({ value: a.id, label: a.name })),
      ...toCheck
        .filter((t) => t.fils < 0 && !t.receipt)
        .map((t) => ({ value: t.item, label: `To check: ${t.what}`, left: t.fils })),
    ] as MoneyOption[],
  };
}
