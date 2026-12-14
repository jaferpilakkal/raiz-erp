// The staff record of somebody the books name. Accounts calls it: only HR writes the staff list.
import { eq, or } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { staffMember, userProfile } from "@/lib/db/schema";

/** By the record's id, or by their login's: until HR has joined the logins to records, one without a record gets its name. */
export async function recordOf(tx: Tx, institutionId: string, id: string): Promise<string> {
  const [known] = await tx
    .select({ id: staffMember.id })
    .from(staffMember)
    .where(or(eq(staffMember.id, id), eq(staffMember.userId, id)));
  if (known) return known.id;
  const [login] = await tx.select({ name: userProfile.fullName }).from(userProfile).where(eq(userProfile.userId, id));
  const [made] = await tx
    .insert(staffMember)
    .values({ institutionId, fullName: login.name, userId: id })
    .onConflictDoNothing()
    .returning({ id: staffMember.id });
  return made?.id ?? recordOf(tx, institutionId, id);
}
