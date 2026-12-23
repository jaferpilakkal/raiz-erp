// Recording a print of a money document (plan M12 decision 11, requirements P2.11): the first is the original, every
// later one is marked COPY. Nothing on the document row changes (ADR-026).
import { eq, sql } from "drizzle-orm";
import type { FamilyUser } from "@/lib/auth/family";
import type { AuthUser } from "@/lib/authz";
import type { Tx } from "@/lib/db/client";
import { documentPrint } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";

export type PrintVia = (typeof documentPrint.via.enumValues)[number];
/** Who printed: a member of staff, or a family through its own sign-in. */
export type Printer = Pick<AuthUser, "id"> | Pick<FamilyUser, "familyId" | "userId">;

/** Records the print and renders it in one transaction: whether an earlier print exists decides COPY, and a render that
 * fails rolls the row back, so a failed first try never uses up the original. A lock per document makes two first
 * requests at once give one original, not two. */
export const recordPrint = <T>(
  who: Printer,
  documentId: string,
  via: PrintVia,
  render: (copy: boolean, tx: Tx) => Promise<T>,
): Promise<T> => recordPrints(who, [documentId], via, ([copy], tx) => render(copy!, tx));

/** The same for documents that go out together (a mail's refund letter and credit note): `copies` in the order given. */
export async function recordPrints<T>(
  /** Null: the system mailing the receipt of a payment made online (`sendEmail` allows no other). */
  who: Printer | null,
  documentIds: string[],
  via: PrintVia,
  render: (copies: boolean[], tx: Tx) => Promise<T>,
): Promise<T> {
  const [actorId, by] = !who
    ? [null, {}]
    : "familyId" in who
      ? [who.userId, { familyId: who.familyId }]
      : [who.id, { printedBy: who.id }];
  return withActor(actorId, "print", async (tx) => {
    // one order for the locks, so two mails naming the same documents cannot wait on each other
    for (const id of [...documentIds].sort()) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${id}))`);
    const copies: boolean[] = [];
    for (const documentId of documentIds) {
      copies.push((await tx.$count(documentPrint, eq(documentPrint.documentId, documentId))) > 0);
      await tx.insert(documentPrint).values({ documentId, via, ...by });
    }
    return render(copies, tx);
  });
}
