// Pending settlement (A5): what is not in the bank yet, what nobody has placed, and where it can arrive.
import { asc, eq, sql, type SQL } from "drizzle-orm";
import type { MoneyOption } from "@/lib/books/forms";
import { shareFee, type Waiting, type WaitingKey } from "@/lib/books/waiting";
import type { Db, Tx } from "@/lib/db/client";
import { bookAccount } from "@/lib/db/schema";
import { formatClass } from "@/lib/format";

/** `receipt`: the money of a payment or refund, which only its account choice may place. */
export type ToCheck = { item: string; day: string; what: string; note: string | null; fils: number; receipt: boolean };

const PENDING_KEYS = sql`('card_waiting', 'nomod_waiting', 'cheque_waiting', 'to_check')`;

/** The payments and unmatched amounts `of` names (`item_id`, `fils`), the oldest first, each with whose it is. */
async function itemsOf(q: Db | Tx, of: SQL) {
  const rows = await q.execute<{
    item: string;
    key: WaitingKey | "to_check";
    day: string;
    no: string;
    reference: string | null;
    note: string | null;
    receipt: boolean;
    payment: string | null;
    student: string | null;
    grade: string | null;
    division: string | null;
    fils: string;
  }>(sql`
    select i.id as item, a.key, case when i.side = 1 then p.id end as payment, i.what as no, i.reference, i.note,
      coalesce(case when i.side = 1 then p.received_on end, i.opened_on)::text as day,
      i.payment_id is not null or i.refund_id is not null as receipt,
      s.full_name as student, g.name as grade, d.name as division, o.fils
    from (${of}) o join book_item i on i.id = o.item_id join book_account a on a.id = i.account_id
      left join payment p on p.id = i.payment_id left join refund r on r.id = i.refund_id
      left join enrolment e on e.id = coalesce(p.enrolment_id, r.enrolment_id)
      left join student s on s.id = e.student_id left join grade g on g.id = e.grade_id
      left join division d on d.id = e.division_id
    where a.key in ${PENDING_KEYS}
    order by day, i.created_at, i.id`);
  return rows.map(({ grade, division, fils, ...r }) => ({
    ...r,
    className: grade && formatClass(grade, division),
    fils: Number(fils),
  }));
}

/** The payments a settlement covered, read from its lines. */
export async function settledPayments(q: Db | Tx, entryId: string): Promise<Waiting[]> {
  const items = await itemsOf(
    q,
    sql`select item_id, -sum(amount_fils) as fils from book_line where entry_id = ${entryId} group by item_id`,
  );
  return items.flatMap(({ key, item, day, no, reference, student, className, fils }) =>
    key === "to_check" ? [] : [{ item, key, day, no, reference, student, className, fils }],
  );
}

export async function pendingOf(q: Db | Tx, institutionId: string) {
  const [open, accounts] = await Promise.all([
    itemsOf(
      q,
      sql`select item_id, sum(amount_fils) as fils from book_line where account_id in (
          select id from book_account where institution_id = ${institutionId} and key in ${PENDING_KEYS})
        group by item_id having sum(amount_fils) <> 0`,
    ),
    q
      .select({
        id: bookAccount.id,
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
  for (const { note, key, receipt, payment, ...w } of open)
    if (key === "to_check") toCheck.push({ item: w.item, day: w.day, what: w.no, note, fils: w.fils, receipt });
    else waiting.push({ ...w, key, feeFils: fees.get(payment ?? "") ?? null });
  return {
    waiting,
    toCheck,
    /** Where a receipt's money can be. */
    places: accounts
      .filter((a) => (a.type === "cash" || a.type === "bank") && a.isActive)
      .map((a) => ({ value: a.id, label: a.name })),
    /** A bank, or money that arrived before anybody knew what it was. */
    into: [
      ...accounts.filter((a) => a.type === "bank" && a.isActive).map((a) => ({ value: a.id, label: a.name })),
      ...toCheck
        .filter((t) => t.fils < 0 && !t.receipt)
        .map((t) => ({ value: t.item, label: `Unmatched: ${t.what}`, left: t.fils })),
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
