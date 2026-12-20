// What Fee collection's money posts by itself (plan M17, decisions 4 and 5), inside Fee collection's own transactions.
// Nothing happens for an institution whose books have not started, or for money received before they did; its later
// cancel counts, since the credit note and the money paid back are of now (DR-66).
import { and, eq, isNull, sql, sum } from "drizzle-orm";
import { countsOn } from "@/lib/books/dates";
import {
  againstDifference,
  income,
  opposite,
  refund as refundLines,
  type AccountKey,
  type Line,
  type NewItem,
  type Open,
  type Place,
} from "@/lib/books/rules";
import type { Tx } from "@/lib/db/client";
import { bookAccount, bookEntry, bookItem, bookLine, payment, receiptFlag, refund } from "@/lib/db/schema";
import { openBooks, postEntry } from "./post";

type Mode = (typeof payment.$inferSelect)["mode"];

/** Where a mode's money is: the box, the provider's waiting account, the bank, or To check until somebody says (§2.6). */
async function placeOf(tx: Tx, institutionId: string, mode: Mode, item: Omit<NewItem, "key">): Promise<Place> {
  if (mode === "cash") return { key: "cash" };
  if (mode === "pos") return { opens: { key: "card_waiting", ...item } };
  if (mode === "cheque") return { opens: { key: "cheque_waiting", ...item } };
  if (mode === "nomod") return { opens: { key: "nomod_waiting", ...item } };
  return mode === "account_transfer" ? bankPlace(tx, institutionId, item) : { opens: { key: "to_check", ...item } };
}

/** Money that went through the bank with nobody asked which: the only one there is, else To check. */
export async function bankPlace(tx: Tx, institutionId: string, item: Omit<NewItem, "key">): Promise<Place> {
  const banks = await tx
    .select({ id: bookAccount.id })
    .from(bookAccount)
    .where(
      and(eq(bookAccount.institutionId, institutionId), eq(bookAccount.type, "bank"), eq(bookAccount.isActive, true)),
    );
  return banks.length === 1 ? { account: banks[0].id } : { opens: { key: "to_check", ...item } };
}

/**
 * What is still open of the main cash box's difference of `day`, its item locked so that nothing else takes it
 * meanwhile; null when there is none.
 */
async function differenceOf(tx: Tx, institutionId: string, day: string): Promise<Open | null> {
  const [d] = await tx.execute<{ id: string }>(sql`
    select i.id from book_item i
    where i.institution_id = ${institutionId} and i.opened_on = ${day} and exists (
      select 1 from book_line own join book_entry e on e.id = own.entry_id and e.kind = 'cash_difference'
        join book_line box on box.entry_id = e.id join book_account a on a.id = box.account_id and a.key = 'cash'
      where own.item_id = i.id)
    for update`);
  if (!d) return null;
  // read after the lock, or it could miss what the one before us took
  const [{ fils }] = await tx
    .select({ fils: sum(bookLine.amountFils) })
    .from(bookLine)
    .where(eq(bookLine.itemId, d.id));
  return { item: d.id, fils: Number(fils) };
}

/**
 * Cash of a day already counted is in that day's difference, so it is first set against it (§2.8). What is paid or given
 * back in the evening after the count is not: those notes were not in the box yet.
 */
export const counted = async (tx: Tx, institutionId: string, day: string, closedTo: string | null, lines: Line[]) =>
  closedTo && day <= closedTo ? againstDifference(lines, await differenceOf(tx, institutionId, day)) : lines;

export async function postPayment(tx: Tx, paymentId: string, today: string): Promise<void> {
  const [p] = await tx.select().from(payment).where(eq(payment.id, paymentId));
  const b = await openBooks(tx, p.institutionId);
  if (!b || p.imported || p.receivedOn < b.goLive) return;
  const { date, late } = countsOn(p.receivedOn, today, b.closedTo);
  const into = await placeOf(tx, p.institutionId, p.mode, {
    what: p.receiptNo,
    reference: p.reference ?? undefined,
    paymentId,
  });
  const lines = income(p.beforeVatFils!, p.vatFils!, { key: "fees" }, into);
  await postEntry(
    tx,
    {
      institutionId: p.institutionId,
      kind: "fee",
      entryDate: date,
      late,
      what: p.receiptNo,
      paymentId,
      createdBy: p.createdBy,
    },
    p.receivedOn < today ? await counted(tx, p.institutionId, p.receivedOn, b.closedTo, lines) : lines,
  );
}

export async function postRefund(tx: Tx, refundId: string, today: string): Promise<void> {
  const [r] = await tx.select().from(refund).where(eq(refund.id, refundId));
  const b = await openBooks(tx, r.institutionId);
  if (!b || r.refundedOn < b.goLive) return;
  const { date, late } = countsOn(r.refundedOn, today, b.closedTo);
  const from = await placeOf(tx, r.institutionId, r.mode, {
    what: r.creditNoteNo,
    reference: r.reference ?? undefined,
    refundId,
  });
  const lines = refundLines(r.beforeVatFils, r.vatFils, from);
  await postEntry(
    tx,
    {
      institutionId: r.institutionId,
      kind: "refund",
      entryDate: date,
      late,
      what: r.creditNoteNo,
      refundId,
      createdBy: r.createdBy,
    },
    r.refundedOn < today ? await counted(tx, r.institutionId, r.refundedOn, b.closedTo, lines) : lines,
  );
}

/**
 * A cancelled receipt: the opposite of all its payment posted, the account chosen later included, on the day of the
 * cancel (`day`). Money already settled is no longer in its waiting item, so a minus item opens there, which the next
 * payout takes in. One received before the books started posted nothing, so its own figures are given back; one carried
 * over from the sheet never posts: its cancel corrects a copying mistake.
 */
export async function postCancel(tx: Tx, paymentId: string, day: string): Promise<void> {
  const [p] = await tx.select().from(payment).where(eq(payment.id, paymentId));
  const b = await openBooks(tx, p.institutionId);
  if (!b) return;
  const [fee] = await tx
    .select({ id: bookEntry.id })
    .from(bookEntry)
    .where(and(eq(bookEntry.paymentId, paymentId), eq(bookEntry.kind, "fee")));
  if (!fee && (p.imported || day < b.goLive)) return;
  // a payout being settled now is waited for, then read
  await tx
    .select({ id: bookItem.id })
    .from(bookItem)
    .where(eq(bookItem.paymentId, paymentId))
    .orderBy(bookItem.id)
    .for("update");
  const posted = await tx.execute<{
    account: string;
    key: AccountKey | null;
    item: string | null;
    fils: string;
    side: number | null;
    held: string | null;
    day: string;
  }>(sql`
    select l.account_id as account, a.key, l.item_id as item, sum(l.amount_fils) as fils, i.side,
      (select sum(x.amount_fils) from book_line x where x.item_id = l.item_id) as held, max(e.entry_date)::text as day
    from book_line l join book_entry e on e.id = l.entry_id join book_account a on a.id = l.account_id
      left join book_item i on i.id = l.item_id
    where e.payment_id = ${paymentId}
    group by l.account_id, a.key, a.sort, l.item_id, i.side having sum(l.amount_fils) <> 0
    order by a.sort`);
  const before = async () =>
    opposite(
      income(
        p.beforeVatFils!,
        p.vatFils!,
        { key: "fees" },
        await placeOf(tx, p.institutionId, p.mode, {
          what: p.receiptNo,
          reference: p.reference ?? undefined,
          paymentId,
        }),
      ),
    );
  const undo = (l: (typeof posted)[number]): Line => {
    const fils = -Number(l.fils);
    if (l.item && (Number(l.held) + fils) * l.side! >= 0) return { at: { item: l.item }, fils };
    if (l.item) return { at: { opens: { key: l.key!, what: p.receiptNo, paymentId } }, fils };
    return { at: l.key ? { key: l.key } : { account: l.account }, fils };
  };
  const lines = fee ? posted.map(undo) : await before();
  const cash = posted.find((l) => l.key === "cash"); // in the books from its day on, the day its account was chosen
  const { date, late } = countsOn(day, day, b.closedTo);
  await postEntry(
    tx,
    {
      institutionId: p.institutionId,
      kind: "fee_cancel",
      entryDate: date,
      late,
      what: p.receiptNo,
      paymentId,
      createdBy: p.cancelledBy!,
    },
    cash ? await counted(tx, p.institutionId, cash.day, b.closedTo, lines) : lines,
  );
  if (!fee) return;
  // a flag on the receipt is settled with it (§2.8)
  await tx
    .update(receiptFlag)
    .set({ settledNote: "Receipt cancelled", settledBy: p.cancelledBy!, settledAt: new Date() })
    .where(and(eq(receiptFlag.entryId, fee.id), isNull(receiptFlag.settledAt)));
}
