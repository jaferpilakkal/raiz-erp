// Day close (A4): the cash counted against the books, each document of the day ticked or flagged, then the day is
// closed and no cash can be dated in it again. Until then, the account of a payment is chosen here too.
import { and, eq, getTableColumns, inArray, isNull, sql, sum, or } from "drizzle-orm";
import { countsOn, nextDay } from "@/lib/books/dates";
import { cashDifference, entry } from "@/lib/books/rules";
import { boxesOf, dayDocuments, firstBusyDay, firstOpenDay, receiptsOf, type Box } from "@/lib/db/books/day";
import type { Tx } from "@/lib/db/client";
import {
  bookAccount,
  bookEntry,
  bookItem,
  bookLine,
  books,
  dayClose,
  dayCloseBox,
  dayCloseCollector,
  dayCount,
  payment,
  receiptFlag,
  refund,
} from "@/lib/db/schema";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import type { AccountChoiceInput, CloseDayInput, FlagInput, SettleFlagInput } from "@/lib/validators/books";
import { counted } from "./fees";
import { openBooks, postEntry } from "./post";
import { done, fail, refused, run, type BooksResult } from "./run";

/**
 * Closes the days from `first` to `last` with the counts of the last one, and returns its id. The days before it had
 * nothing to count: their boxes stay as full as they were in the morning of the last.
 */
export async function closeDays(
  tx: Tx,
  by: { actorId: string; institutionId: string; first: string; last: string; now: Date },
  counts: (Box & { counted: number; reason?: string })[],
): Promise<string> {
  const { actorId, institutionId, first, last, now } = by;
  const days: string[] = [];
  for (let d = first; d <= last; d = nextDay(d)) days.push(d);
  const closed = await tx
    .insert(dayClose)
    .values(days.map((day) => ({ institutionId, day, closedBy: actorId, closedAt: now })))
    .returning({ id: dayClose.id, day: dayClose.day });
  if (counts.length)
    await tx.insert(dayCloseBox).values(
      closed.flatMap(({ id, day }) =>
        counts.map((c) => ({
          institutionId,
          dayCloseId: id,
          accountId: c.id,
          expectedFils: day === last ? c.shouldHold : c.rows[0].fils,
          countedFils: day === last ? c.counted : c.rows[0].fils,
          reason: day === last && c.counted !== c.shouldHold ? c.reason : null,
        })),
      ),
    );
  return closed.find((d) => d.day === last)!.id;
}

/**
 * Closes a day, or sends its count to the super admin: cash that does not match is booked only by whoever may close
 * with a difference, `differs` (the owner, 1 Jan 2027; ADR-066). What is sent is a proposal: closing works everything
 * out again. `now` is the instant of it, which the database checks the day against, as `collectPayment`'s.
 */
export async function closeDay(
  actorId: string,
  input: CloseDayInput,
  today: string,
  { differs }: { differs: boolean },
  now = new Date(),
): Promise<BooksResult & { sent?: boolean }> {
  const { institutionId, day } = input;
  let sent = false;
  const r = await run(actorId, "books", async (tx) => {
    // held for the writers: nothing is posted between the count and the close
    const [b] = await tx
      .select({ goLive: books.goLive })
      .from(books)
      .where(eq(books.institutionId, institutionId))
      .for("update");
    if (!b) return refused("books_not_started");
    if (day < b.goLive) return refused("books_before_go_live");
    if (day > today) return fail("not_over", "That day is still to come.");
    const first = await firstOpenDay(tx, institutionId, b.goLive);
    if (day < first) return fail("closed", "That day is closed already.");
    const busy = await firstBusyDay(tx, institutionId, first, day);
    if (busy && busy < day) return fail("earlier_open", `Close ${formatDate(busy)} first: days close in order.`);

    const boxes = await boxesOf(tx, institutionId, day);
    const documents = await dayDocuments(tx, institutionId, day);
    if (boxes.some((x) => input.box[x.id]?.shown !== x.shouldHold))
      return fail("moved", "Something was entered meanwhile, so the cash figures are new. Look again, then close.");
    if (documents.some((d) => !d.flag && !input.tick[d.id]))
      return fail("unticked", "Tick or flag every payment, refund and cancelled receipt first.");
    const counts = boxes.map((x) => {
      const { counted, reason } = input.box[x.id];
      return { ...x, counted, difference: counted - x.shouldHold, reason };
    });
    const unsaid = counts.find((c) => c.difference && !c.reason);
    if (unsaid) return fail("reason", `${unsaid.name} does not match the books. Give the reason.`);
    if (!differs && counts.some((c) => c.difference)) {
      await tx.insert(dayCount).values({ institutionId, day, counted: input, sentBy: actorId, sentAt: now });
      sent = true;
      return done;
    }

    for (const c of counts)
      if (c.difference)
        await postEntry(
          tx,
          { institutionId, kind: "cash_difference", entryDate: day, what: c.name, note: c.reason, createdBy: actorId },
          cashDifference({ account: c.id }, c.difference, `Cash difference, ${formatDate(day)}`),
        );

    const dayCloseId = await closeDays(tx, { actorId, institutionId, first, last: day, now }, counts);
    const handed = receiptsOf(documents).flatMap((c) => {
      const handedFils = c.counted ? input.handed[c.collectorId]?.[c.mode as "cash" | "pos"] : undefined;
      return handedFils === undefined
        ? []
        : [{ institutionId, dayCloseId, userId: c.collectorId, mode: c.mode, receiptsFils: c.fils, handedFils }];
    });
    if (handed.length) await tx.insert(dayCloseCollector).values(handed);
    return done;
  });
  return r.ok ? { ...r, sent } : r;
}

/** The day a payment or refund was recorded, where the school is. */
const recordedOn = (at: typeof payment.createdAt | typeof refund.createdAt) =>
  sql<string>`(${at} at time zone ${env().APP_TIMEZONE})::date::text`;

/** Where the money of a payment or refund in To check is: a second entry of the same payment, so the first stays. */
export function chooseAccount(
  actorId: string,
  { institutionId, item, account }: AccountChoiceInput,
  today: string,
): Promise<BooksResult> {
  return run(actorId, "books", async (tx) => {
    const b = await openBooks(tx, institutionId);
    if (!b) return refused("books_not_started");
    // only what lies in To check: a cheque or a payout on its way reaches the bank by being settled
    const [it] = await tx
      .select(getTableColumns(bookItem))
      .from(bookItem)
      .innerJoin(bookAccount, eq(bookAccount.id, bookItem.accountId))
      .where(and(eq(bookItem.id, item), eq(bookItem.institutionId, institutionId), eq(bookAccount.key, "to_check")));
    const [to] = await tx
      .select({ id: bookAccount.id, key: bookAccount.key })
      .from(bookAccount)
      .where(
        and(
          eq(bookAccount.id, account),
          eq(bookAccount.institutionId, institutionId),
          eq(bookAccount.isActive, true),
          inArray(bookAccount.type, ["cash", "bank"]),
        ),
      );
    if (!it || !(it.paymentId || it.refundId) || !to) return fail("not_found", "Choose the account from the list.");
    // the receipt first and then its item, the order a cancel takes them in
    const [own] = it.paymentId
      ? await tx
          .select({ day: payment.receivedOn, recorded: recordedOn(payment.createdAt) })
          .from(payment)
          .where(eq(payment.id, it.paymentId))
          .for("key share")
      : await tx
          .select({ day: refund.refundedOn, recorded: recordedOn(refund.createdAt) })
          .from(refund)
          .where(eq(refund.id, it.refundId!));
    // the count that met the cash: of its own day when recorded later, else of the day it counts on, which is the next
    // one for money of the evening after the count
    const day = own.recorded > own.day ? own.day : it.openedOn;
    await tx.select({ id: bookItem.id }).from(bookItem).where(eq(bookItem.id, it.id)).for("update");
    const [{ left }] = await tx
      .select({ left: sum(bookLine.amountFils) })
      .from(bookLine)
      .where(eq(bookLine.itemId, it.id));
    const fils = Number(left);
    if (!fils) return fail("chosen", "Its account is chosen already.");
    const { date, late } = countsOn(it.openedOn, today, b.closedTo);
    const lines = entry([to.key === "cash" ? { key: "cash" } : { account: to.id }, fils], [{ item: it.id }, -fils]);
    await postEntry(
      tx,
      {
        institutionId,
        kind: "account_choice",
        entryDate: date,
        late,
        what: it.what,
        paymentId: it.paymentId,
        refundId: it.refundId,
        createdBy: actorId,
      },
      await counted(tx, institutionId, day, b.closedTo, lines),
    );
    return done;
  });
}

/** Marks a document of an open day as not right. */
export function flagReceipt(actorId: string, { institutionId, entryId, note }: FlagInput): Promise<BooksResult> {
  return run(
    actorId,
    "books",
    async (tx) => {
      const b = await openBooks(tx, institutionId);
      const [e] = await tx
        .select({ day: bookEntry.entryDate })
        .from(bookEntry)
        .where(
          and(
            eq(bookEntry.id, entryId),
            eq(bookEntry.institutionId, institutionId),
            inArray(bookEntry.kind, ["fee", "refund", "fee_cancel"]),
          ),
        );
      if (!b || !e || (b.closedTo && e.day <= b.closedTo))
        return fail("closed", "Only a payment, refund or cancelled receipt of an open day can be flagged.");
      await tx.insert(receiptFlag).values({ institutionId, entryId, note, flaggedBy: actorId });
      return done;
    },
    { receipt_flag_entry_id_unique: "This one is flagged already." },
  );
}

/**
 * The note that settles a flag: from whoever took the money, or from anyone who keeps these books (`anyone`). Money
 * paid online was taken by nobody: whoever may collect at the institution (`collects`) settles it.
 */
export function settleFlag(
  actorId: string,
  { institutionId, flagId, note }: SettleFlagInput,
  anyone: boolean,
  collects = false,
): Promise<BooksResult> {
  return run(actorId, "books", async (tx) => {
    const theirs = tx
      .select({ id: bookEntry.id })
      .from(bookEntry)
      .where(or(eq(bookEntry.createdBy, actorId), collects ? isNull(bookEntry.createdBy) : undefined));
    const settled = await tx
      .update(receiptFlag)
      .set({ settledNote: note, settledBy: actorId, settledAt: new Date() })
      .where(
        and(
          eq(receiptFlag.id, flagId),
          eq(receiptFlag.institutionId, institutionId),
          isNull(receiptFlag.settledAt),
          anyone ? undefined : inArray(receiptFlag.entryId, theirs),
        ),
      )
      .returning({ id: receiptFlag.id });
    return settled.length ? done : fail("settled", "This flag is settled already, or is not yours.");
  });
}
