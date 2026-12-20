// Starting an institution's books (plan M17, decision 6): the go-live date, the opening balances, every payment,
// cancelled receipt and refund since, and HR's money since (DR-14), in the caller's transaction and through the functions
// that post them from then on.
import { and, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { opening, opposite, type Line } from "@/lib/books/rules";
import { currentOpening } from "@/lib/db/books/setup";
import type { Tx } from "@/lib/db/client";
import { bookAccount, books, payment, refund, salaryAdvance } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { bringIn, oneAtATime, openingAdvances, tieAdvances } from "@/lib/workflows/hr/books";
import { postCancel, postPayment, postRefund } from "./fees";
import { linesOf, openBooks, postEntry } from "./post";
import { Refused } from "./run";

type Books = { institutionId: string; goLive: string; createdBy: string };

/**
 * The balances typed at go-live, as the books' first entry, with the advances HR had paid out by then (DR-65); the rest
 * goes to Opening balances. `again` when the books have started.
 */
async function postOpening(tx: Tx, { institutionId, goLive, createdBy }: Books, typed: Line[], again: boolean) {
  const advances = await openingAdvances(tx, institutionId, goLive, again);
  const balances = [...typed, ...advances.map((a) => a.line)];
  if (!balances.length) return;
  const head = { institutionId, kind: "opening", entryDate: goLive, what: "Opening balances", createdBy } as const;
  await postEntry(tx, head, opening(balances));
  await tieAdvances(tx, advances);
}

/** The opening list once more: the entry that stands is taken back, and the list posted as it is now. */
export async function repostOpening(tx: Tx, b: Books, before: string | null, typed: Line[]) {
  if (before)
    await postEntry(
      tx,
      {
        institutionId: b.institutionId,
        kind: "reversal",
        entryDate: b.goLive,
        what: "Opening balances",
        note: "The opening list was saved again",
        reversesId: before,
        createdBy: b.createdBy,
      },
      opposite(await linesOf(tx, before)),
    );
  await postOpening(tx, b, typed, true);
}

/**
 * HR paid out an advance or took a part of one back ahead of the books' first day, when nothing posts yet: the opening
 * list, saved ahead of that day, takes the advances as they stand now.
 */
export async function advancesChanged(tx: Tx, by: Omit<Books, "goLive">, today: string) {
  const { institutionId } = by;
  const b = await openBooks(tx, institutionId);
  if (!b || b.goLive <= today) return;
  const own = await tx
    .select({ id: salaryAdvance.itemId })
    .from(salaryAdvance)
    .where(and(eq(salaryAdvance.institutionId, institutionId), isNotNull(salaryAdvance.itemId)));
  const [rest] = await tx
    .select({ id: bookAccount.id })
    .from(bookAccount)
    .where(and(eq(bookAccount.institutionId, institutionId), eq(bookAccount.key, "opening")));
  const before = await currentOpening(tx, institutionId);
  const typed = (before ? await linesOf(tx, before) : []).filter(({ at }) =>
    "item" in at ? !own.some((a) => a.id === at.item) : !("account" in at && at.account === rest.id),
  );
  await repostOpening(tx, { ...by, goLive: b.goLive }, before, typed);
}

/** False when somebody has started them already. The caller has authorized the actor. */
export async function startBooks(
  tx: Tx,
  b: { institutionId: string; goLive: string; startedBy: string; yearMonth?: number },
  balances: Line[],
  today: string,
): Promise<boolean> {
  const { institutionId, goLive, startedBy } = b;
  await oneAtATime(tx);
  // waits for the payments being saved now and holds back the next ones: each is brought in here or posts itself.
  // Exclusive, not share: a cancel locks its payment's row first, and the entry posted here would wait for that row
  await tx.execute(sql`lock table ${payment}, ${refund} in exclusive mode`);
  const sheet = await tx
    .select({ no: payment.receiptNo })
    .from(payment)
    .where(
      and(
        eq(payment.institutionId, institutionId),
        eq(payment.imported, true),
        isNull(payment.cancelledAt),
        gte(payment.receivedOn, goLive),
      ),
    )
    .orderBy(payment.receivedOn, payment.receiptNo);
  if (sheet.length)
    throw new Refused(
      "imported",
      `Receipts carried over from the sheet are dated ${formatDate(goLive)} or later, and the books never take those in: ${sheet.map((p) => p.no).join(", ")}. Choose a day after the last of them.`,
    );
  const started = await tx.insert(books).values(b).onConflictDoNothing().returning({ id: books.id });
  if (!started.length) return false;
  const by = { institutionId, createdBy: startedBy };
  await postOpening(tx, { ...by, goLive }, balances, false);

  // shortcut: one payment at a time, some ten queries each; batch them if books ever start long after their go-live
  for (const { id } of await tx
    .select({ id: payment.id })
    .from(payment)
    .where(and(eq(payment.institutionId, institutionId), gte(payment.receivedOn, goLive)))
    .orderBy(payment.receivedOn, payment.createdAt, payment.id))
    await postPayment(tx, id, today);
  const cancelDay = sql<string>`(${payment.cancelledAt} at time zone ${env().APP_TIMEZONE})::date::text`;
  const cancelled = await tx
    .select({ id: payment.id, day: cancelDay })
    .from(payment)
    .where(and(eq(payment.institutionId, institutionId), gte(cancelDay, goLive)))
    .orderBy(payment.cancelledAt, payment.id);
  for (const { id, day } of cancelled) await postCancel(tx, id, day);
  const refunds = await tx
    .select({ id: refund.id })
    .from(refund)
    .where(and(eq(refund.institutionId, institutionId), gte(refund.refundedOn, goLive)))
    .orderBy(refund.refundedOn, refund.createdAt, refund.id);
  for (const { id } of refunds) await postRefund(tx, id, today);
  await bringIn(tx, by, goLive);
  return true;
}
