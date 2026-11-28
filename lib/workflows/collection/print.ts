// Recording a print of a money document (plan M12 decision 11, requirements P2.11): the first is the original, every
// later one is marked COPY. Nothing on the document row changes (ADR-026).
import { eq, sql } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import type { Tx } from "@/lib/db/client";
import { documentPrint } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";

export type PrintVia = (typeof documentPrint.via.enumValues)[number];

/** Records the print and renders it in one transaction: whether an earlier print exists decides COPY, and a render that
 * fails rolls the row back, so a failed first try never uses up the original. A lock per document makes two first
 * requests at once give one original, not two. */
export async function recordPrint<T>(
  actor: AuthUser,
  documentId: string,
  via: PrintVia,
  render: (copy: boolean, tx: Tx) => Promise<T>,
): Promise<T> {
  return withActor(actor.id, "print", async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${documentId}))`);
    const earlier = await tx.$count(documentPrint, eq(documentPrint.documentId, documentId));
    await tx.insert(documentPrint).values({ documentId, via, printedBy: actor.id });
    return render(earlier > 0, tx);
  });
}
