import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { bookAccount, books, institution } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";

/** Demo Super Admin (seed). */
export const SUPER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

export type TestBooks = { id: string; account: Record<string, string> };

/** A throwaway institution, its accounts by key; its books started on `goLive`, or not started. */
export async function testBooks(name: string, goLive: string | null): Promise<TestBooks> {
  const tag = `${name}${Date.now() % 1e6}`;
  return withActor(SUPER, "test", async (tx) => {
    const [{ id }] = await tx
      .insert(institution)
      .values({
        name: `Example ${tag}`,
        shortCode: tag,
        receiptNoFormat: `${tag}-{YYYY}-{N}`,
        creditNoteFormat: `${tag}-CN-{YYYY}-{N}`,
      })
      .returning({ id: institution.id });
    if (goLive) await tx.insert(books).values({ institutionId: id, goLive, startedBy: SUPER });
    const rows = await tx.select().from(bookAccount).where(eq(bookAccount.institutionId, id));
    return { id, account: Object.fromEntries(rows.filter((r) => r.key).map((r) => [r.key, r.id])) };
  });
}

/** Deletes the institutions' books; money rows are insert-only by trigger, so with the triggers off. */
export async function cleanBooks(ids: string[]) {
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    for (const t of [
      "book_line",
      "book_entry",
      "book_item",
      "book_party",
      "day_close",
      "month_close",
      "books",
      "book_account",
    ])
      await tx.execute(sql`delete from ${sql.identifier(t)} where ${inArray(sql`institution_id`, ids)}`);
    await tx.delete(institution).where(inArray(institution.id, ids));
  });
}
