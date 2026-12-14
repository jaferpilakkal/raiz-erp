// Starting an institution's books (plan M17, decision 6): the go-live date, the opening balances, and every payment,
// cancelled receipt and refund since, in the caller's transaction and through the functions that post them from then on.
import { and, eq, gte, isNotNull, sql } from "drizzle-orm";
import { opening, type Line } from "@/lib/books/rules";
import type { Tx } from "@/lib/db/client";
import { books, payment, refund } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { postCancel, postPayment, postRefund } from "./fees";
import { postEntry } from "./post";

/** The balances typed at go-live, as the books' first entry; the rest goes to Opening balances. */
export async function postOpening(
  tx: Tx,
  b: { institutionId: string; goLive: string; createdBy: string },
  balances: Line[],
) {
  const { institutionId, goLive: entryDate, createdBy } = b;
  if (balances.length)
    await postEntry(
      tx,
      { institutionId, kind: "opening", entryDate, what: "Opening balances", createdBy },
      opening(balances),
    );
}

/** False when somebody has started them already. The caller has authorized the actor. */
export async function startBooks(
  tx: Tx,
  b: { institutionId: string; goLive: string; startedBy: string },
  balances: Line[],
  today: string,
): Promise<boolean> {
  const { institutionId, goLive, startedBy } = b;
  // waits for the payments being saved now and holds back the next ones: each is brought in here or posts itself.
  // Exclusive, not share: a cancel locks its payment's row first, and the entry posted here would wait for that row
  await tx.execute(sql`lock table ${payment}, ${refund} in exclusive mode`);
  const started = await tx
    .insert(books)
    .values({ institutionId, goLive, startedBy })
    .onConflictDoNothing()
    .returning({ id: books.id });
  if (!started.length) return false;
  await postOpening(tx, { institutionId, goLive, createdBy: startedBy }, balances);

  // shortcut: one payment at a time, some ten queries each; batch them if books ever start long after their go-live
  const since = and(eq(payment.institutionId, institutionId), gte(payment.receivedOn, goLive));
  for (const { id } of await tx
    .select({ id: payment.id })
    .from(payment)
    .where(since)
    .orderBy(payment.receivedOn, payment.createdAt, payment.id))
    await postPayment(tx, id, today);
  const cancelled = await tx
    .select({
      id: payment.id,
      day: sql<string>`(${payment.cancelledAt} at time zone ${env().APP_TIMEZONE})::date::text`,
    })
    .from(payment)
    .where(and(since, isNotNull(payment.cancelledAt)))
    .orderBy(payment.cancelledAt, payment.id);
  for (const { id, day } of cancelled) await postCancel(tx, id, day);
  const refunds = await tx
    .select({ id: refund.id })
    .from(refund)
    .where(and(eq(refund.institutionId, institutionId), gte(refund.refundedOn, goLive)))
    .orderBy(refund.refundedOn, refund.createdAt, refund.id);
  for (const { id } of refunds) await postRefund(tx, id, today);
  return true;
}
