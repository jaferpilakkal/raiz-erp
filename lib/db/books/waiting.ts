// What is on its way to the bank, what nobody has placed yet, and where it can arrive (A5).
import { asc, eq, sql } from "drizzle-orm";
import type { Choices, MoneyOption } from "@/lib/books/forms";
import { shareFee, WAITING, type Waiting, type WaitingKey } from "@/lib/books/waiting";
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
      payment: string | null;
      fils: string;
    }>(sql`
      select i.id as item, a.key, p.id as payment, coalesce(p.received_on, i.opened_on)::text as day, i.what as no, i.reference, i.note,
        i.payment_id is not null or i.refund_id is not null as receipt,
        sum(l.amount_fils) as fils
      from book_item i join book_account a on a.id = i.account_id join book_line l on l.item_id = i.id
        left join payment p on p.id = i.payment_id and i.side = 1
      where i.institution_id = ${institutionId}
        and a.key in ('card_waiting', 'nomod_waiting', 'cheque_waiting', 'to_check')
      group by i.id, a.key, p.id having sum(l.amount_fils) <> 0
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
  const fees = await nomodFees(
    q,
    open.flatMap((w) => (w.key === "nomod_waiting" && w.payment ? [w.payment] : [])),
  );
  const waiting: Waiting[] = [];
  const toCheck: ToCheck[] = [];
  for (const { note, key, receipt, payment, ...w } of open) {
    const fils = Number(w.fils);
    if (key in WAITING) waiting.push({ ...w, key: key as WaitingKey, fils, feeFils: fees.get(payment ?? "") ?? null });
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

/** Each payment's share of its online payment's fee, where Nomod told one. */
async function nomodFees(q: Db | Tx, paymentIds: string[]) {
  const shares = new Map<string, number>();
  if (!paymentIds.length) return shares;
  // all of each online payment's receipts, the settled ones too: each takes its own part of the one fee
  const rows = await q.execute<{ id: string; online: string; amount: number; fee: number }>(sql`
    select p.id, p.online_payment_id as online, p.amount, o.fee_fils as fee
    from payment p join online_payment o on o.id = p.online_payment_id
    where o.fee_fils is not null and p.online_payment_id in (
      select online_payment_id from payment where id in (${sql.join(
        paymentIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )}))
    order by p.online_payment_id, p.id`);
  for (const of of Map.groupBy(rows, (r) => r.online).values())
    shareFee(
      of[0]!.fee,
      of.map((r) => r.amount),
    ).forEach((share, i) => shares.set(of[i]!.id, share));
  return shares;
}
