// The one way into the books (plan M17, decision 3): an entry, the open items it starts and its lines, in the caller's
// transaction. The pure rules of lib/books decide the lines; the database refuses what they may never be.
import { and, eq, inArray, max } from "drizzle-orm";
import type { Line, Place } from "@/lib/books/rules";
import type { Tx } from "@/lib/db/client";
import { bookAccount, bookEntry, bookItem, bookLine, books, dayClose } from "@/lib/db/schema";

/** `id` only for the first half of an entry between the institutions: both halves name it in `pairId`. */
export type EntryHead = Omit<typeof bookEntry.$inferInsert, "createdAt">;

/**
 * The institution's books, held open until the transaction ends so that no day or month closes meanwhile: the go-live
 * date and the last closed day. Null when they have not started.
 */
export async function openBooks(tx: Tx, institutionId: string) {
  const [b] = await tx
    .select({ goLive: books.goLive })
    .from(books)
    .where(eq(books.institutionId, institutionId))
    .for("share");
  if (!b) return null;
  const [{ day }] = await tx
    .select({ day: max(dayClose.day) })
    .from(dayClose)
    .where(eq(dayClose.institutionId, institutionId));
  return { goLive: b.goLive, closedTo: day };
}

/** An entry's lines as they were written, for the entry that reverses it. */
export async function linesOf(tx: Tx, entryId: string): Promise<Line[]> {
  const rows = await tx
    .select({ account: bookLine.accountId, item: bookLine.itemId, fils: bookLine.amountFils })
    .from(bookLine)
    .where(eq(bookLine.entryId, entryId));
  return rows.map(({ account, item, fils }) => ({ at: item ? { item } : { account }, fils }));
}

/** Writes one entry and returns its id. Its lines' items are locked in one order, so two entries never wait for each other. */
export async function postEntry(tx: Tx, head: EntryHead, lines: Line[]): Promise<string> {
  const { institutionId } = head;
  const [{ id: entryId }] = await tx.insert(bookEntry).values(head).returning({ id: bookEntry.id });

  const keyOf = (at: Place) => ("key" in at ? at.key : "opens" in at ? at.opens.key : null);
  const keys = [...new Set(lines.flatMap((l) => keyOf(l.at) ?? []))];
  const itemIds = lines.flatMap((l) => ("item" in l.at ? [l.at.item] : []));
  const byKey = new Map(
    keys.length
      ? (
          await tx
            .select({ key: bookAccount.key, id: bookAccount.id })
            .from(bookAccount)
            .where(and(eq(bookAccount.institutionId, institutionId), inArray(bookAccount.key, keys)))
        ).map((a) => [a.key, a.id])
      : [],
  );
  const byItem = new Map(
    itemIds.length
      ? (
          await tx
            .select({ id: bookItem.id, accountId: bookItem.accountId })
            .from(bookItem)
            .where(and(eq(bookItem.institutionId, institutionId), inArray(bookItem.id, itemIds)))
            .orderBy(bookItem.id)
            .for("update")
        ).map((i) => [i.id, i.accountId])
      : [],
  );

  const rows: (typeof bookLine.$inferInsert)[] = [];
  for (const { at, fils } of lines) {
    const line = { entryId, institutionId, amountFils: fils };
    if ("account" in at) rows.push({ ...line, accountId: at.account });
    else if ("key" in at) rows.push({ ...line, accountId: byKey.get(at.key)! });
    else if ("item" in at) rows.push({ ...line, accountId: byItem.get(at.item)!, itemId: at.item });
    else {
      const { key, ...item } = at.opens;
      const accountId = byKey.get(key)!;
      const [{ id }] = await tx
        .insert(bookItem)
        .values({ ...item, institutionId, accountId, side: Math.sign(fils), openedOn: head.entryDate })
        .returning({ id: bookItem.id });
      rows.push({ ...line, accountId, itemId: id });
    }
  }
  await tx.insert(bookLine).values(rows);
  return entryId;
}
