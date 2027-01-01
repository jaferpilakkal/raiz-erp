// Reserved cash and money the bank holds (design §5.5): an amount that only splits a balance. No entry, no total moves.
import { balances } from "@/lib/db/books/sheet";
import { bookSetAside } from "@/lib/db/schema";
import { formatFils } from "@/lib/format";
import type { SetAsideInput } from "@/lib/validators/books";
import { openBooks } from "./post";
import { done, fail, run, type BooksResult } from "./run";

/** The cash in hand or a bank account keeps `amount` aside from that day on; 0 releases it. A closed day is refused by the table's guard. */
export function setAside(actorId: string, input: SetAsideInput, today: string): Promise<BooksResult> {
  const { institutionId, account, amount, fromDay, note } = input;
  return run(actorId, "set_aside", async (tx) => {
    await openBooks(tx, institutionId); // no day closes meanwhile
    if (fromDay > today) return fail("future", "That day is still to come.");
    const { cash, bank } = await balances(tx, institutionId, fromDay);
    const parts = [...cash, ...bank];
    const at = parts.findIndex((p) => p.setAside?.account === account);
    if (at < 0) return fail("invalid", "Choose the cash or a bank account");
    const held = parts[at - 1]!.fils + parts[at]!.fils; // what is free stands before what is set aside
    if (amount && amount > held) return fail("too_much", `The balance is ${formatFils(Math.max(held, 0))}`);
    await tx.insert(bookSetAside).values({ institutionId, accountId: account, amountFils: amount, fromDay, note, createdBy: actorId }); // prettier-ignore
    return done;
  });
}
