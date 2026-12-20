// Reverse (A3): an entry made by hand is put right by its opposite, dated today; the first one stays. An event in both
// institutions' books is reversed in both.
import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { mayReverse } from "@/lib/books/kinds";
import { opposite } from "@/lib/books/rules";
import { bookEntry, vatSettledMonth } from "@/lib/db/schema";
import type { ReverseInput } from "@/lib/validators/books";
import { linesOf, postEntry } from "./post";
import { done, fail, run, type BooksResult } from "./run";

export async function reverseEntry(
  actorId: string,
  { institutionId, entryId, reason }: ReverseInput,
  today: string,
  /** Whoever may make an adjustment entry may reverse one. */
  adjusts: boolean,
): Promise<BooksResult> {
  return run(
    actorId,
    "books",
    async (tx) => {
      const [entry] = await tx
        .select()
        .from(bookEntry)
        .where(and(eq(bookEntry.id, entryId), eq(bookEntry.institutionId, institutionId)));
      if (!entry || !mayReverse(entry.kind))
        return fail("not_by_hand", "This entry is not reversed here: it is put right where it came from.");
      if (entry.kind === "adjustment" && !adjusts)
        return fail("super_admin", "An adjustment entry is reversed by the super admin.");
      // one order for both halves, so two reversals never wait for each other
      const halves = entry.pairId
        ? await tx
            .select()
            .from(bookEntry)
            .where(eq(bookEntry.pairId, entry.pairId))
            .orderBy(asc(bookEntry.institutionId))
        : [entry];
      const first = randomUUID();
      for (const [i, e] of halves.entries())
        await postEntry(
          tx,
          {
            id: i ? undefined : first,
            institutionId: e.institutionId,
            kind: "reversal",
            entryDate: today,
            what: e.what,
            partyId: e.partyId,
            purchasedFrom: e.purchasedFrom,
            note: reason,
            reversesId: e.id,
            byOther: e.institutionId !== institutionId,
            pairId: entry.pairId && first,
            createdBy: actorId,
          },
          opposite(await linesOf(tx, e.id)),
        );
      // the months a VAT payment or refund settled can be settled again
      await tx.update(vatSettledMonth).set({ freedBy: first }).where(eq(vatSettledMonth.entryId, entry.id));
      return done;
    },
    {
      book_entry_reverses_id_unique: "This entry is reversed already.",
      books_item_passed: "Something was already paid or settled against this entry. Reverse that entry first.",
      books_day_closed: "Today's cash is counted and closed. Reverse it tomorrow.",
    },
  );
}
