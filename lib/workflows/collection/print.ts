// Recording a print of a money document (plan M12 decision 11, requirements P2.11): the first is the original, every
// later one is marked COPY. Nothing on the document row changes (ADR-026).
import { eq, sql } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { documentPrint } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";

export type PrintVia = (typeof documentPrint.via.enumValues)[number];

/** Inserts the print row and says whether an earlier one existed (so this render is a COPY). A lock per document
 * makes two first requests at once give one original, not two. */
export async function recordPrint(actor: AuthUser, documentId: string, via: PrintVia): Promise<{ copy: boolean }> {
  return withActor(actor.id, "print", async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${documentId}))`);
    const earlier = await tx.$count(documentPrint, eq(documentPrint.documentId, documentId));
    await tx.insert(documentPrint).values({ documentId, via, printedBy: actor.id });
    return { copy: earlier > 0 };
  });
}
