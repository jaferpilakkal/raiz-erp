// Money on its way (A5): a payout or a cheque settled into the bank, and the note on an amount to check.
import { and, eq } from "drizzle-orm";
import { payoutLines, WAITING } from "@/lib/books/waiting";
import { onItsWay } from "@/lib/db/books/waiting";
import { bookAccount, bookItem } from "@/lib/db/schema";
import type { ItemNoteInput, SettleInput } from "@/lib/validators/books";
import { openBooks, postEntry } from "./post";
import { done, fail, refused, run, type BooksResult } from "./run";

export async function settlePayout(actorId: string, input: SettleInput, today: string): Promise<BooksResult> {
  const { institutionId, kind, date, items, note } = input;
  if (date > today) return fail("after_today", "The date is after today.");
  return run(actorId, "books", async (tx) => {
    if (!(await openBooks(tx, institutionId))) return refused("books_not_started");
    const now = await onItsWay(tx, institutionId);
    const covered = now.waiting.filter((w) => w.key === kind && items.includes(w.item));
    if (covered.length < items.length)
      return fail("settled", "One of these payments was settled or cancelled meanwhile. Look at the list again.");
    if (covered.some((w) => w.day > date))
      return fail("before_paid", "One of these payments was received after that day. Check the date.");
    const to = now.into.find((o) => o.value === input.into);
    if (!to) return fail("not_offered", "Choose the account it reached.");
    const cheque = kind === "cheque_waiting";
    if (!items.length && (cheque || !note))
      return cheque
        ? fail("invalid", "Tick the cheque that cleared.")
        : fail("no_note", "No payment is ticked: say in the note what is known about it.");
    const total = covered.reduce((sum, w) => sum + w.fils, 0);
    const arrived = cheque ? total : input.arrived;
    // nothing arrives when what is taken back comes to the same as the payments
    if (!arrived && (!items.length || total)) return fail("invalid", "Enter the amount that arrived.");
    const into = to.left === undefined ? { account: to.value } : { item: to.value };
    const lines = payoutLines(kind, covered, arrived, into, note);
    if (!lines)
      return items.length
        ? fail("too_much", "More arrived than these payments come to. Tick the others it covers.")
        : fail("not_offered", "Choose the bank it reached.");
    await postEntry(
      tx,
      { institutionId, kind: "settle", entryDate: date, what: WAITING[kind].payout, note, createdBy: actorId },
      lines,
    );
    return done;
  });
}

/** What is known of an amount to check: a month closes only once each has its note (§2.9). */
export async function saveItemNote(
  actorId: string,
  { institutionId, item, note }: ItemNoteInput,
): Promise<BooksResult> {
  return run(actorId, "books", async (tx) => {
    const [it] = await tx
      .select({ id: bookItem.id })
      .from(bookItem)
      .innerJoin(bookAccount, eq(bookAccount.id, bookItem.accountId))
      .where(and(eq(bookItem.id, item), eq(bookItem.institutionId, institutionId), eq(bookAccount.key, "to_check")));
    if (!it) return fail("not_found", "This amount is no longer here.");
    await tx.update(bookItem).set({ note }).where(eq(bookItem.id, it.id));
    return done;
  });
}
