// Who a bill, a debt or a deposit is with. One list per institution, so a name is typed once and found again.
import { and, desc, eq, inArray, notInArray, or, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { bookParty } from "@/lib/db/schema";
import { pickable } from "@/lib/db/books/people";
import { recordOf } from "@/lib/workflows/hr/record";

/** The party of an outsider's name, added when it is new; letter case does not count. Nobody on the staff list is found. */
export async function partyNamed(tx: Tx, institutionId: string, name: string): Promise<string> {
  const [made] = await tx
    .insert(bookParty)
    .values({ institutionId, kind: "outside", name })
    .onConflictDoNothing()
    .returning({ id: bookParty.id });
  if (made) return made.id;
  const [found] = await tx
    .select({ id: bookParty.id })
    .from(bookParty)
    .where(and(eq(bookParty.institutionId, institutionId), sql`lower(${bookParty.name}) = lower(${name})`));
  return found.id;
}

/** The party of somebody on the staff list: their name is their record's, so it is never typed or kept here. */
export async function partyOfStaff(tx: Tx, institutionId: string, person: string): Promise<string> {
  const staffId = await recordOf(tx, person);
  const [made] = await tx
    .insert(bookParty)
    .values({ institutionId, kind: "staff", staffId })
    .onConflictDoNothing()
    .returning({ id: bookParty.id });
  if (made) return made.id;
  const [found] = await tx
    .select({ id: bookParty.id })
    .from(bookParty)
    .where(
      and(eq(bookParty.institutionId, institutionId), eq(bookParty.staffId, staffId), eq(bookParty.isActive, true)),
    );
  return found.id;
}

/**
 * HR joined a name to its person's record: what the books kept under the name goes there, with what is still owed
 * (DR-58). Where the record has a book of its own, the name's stays beside it, switched off.
 */
export async function movePartyTo(tx: Tx, from: string, to: string) {
  const own = tx
    .select({ id: bookParty.institutionId })
    .from(bookParty)
    .where(and(eq(bookParty.staffId, to), eq(bookParty.isActive, true)));
  const isActive = sql<boolean>`${bookParty.isActive} and ${notInArray(bookParty.institutionId, own)}`;
  await tx.update(bookParty).set({ staffId: to, isActive }).where(eq(bookParty.staffId, from));
}

/** The other institution, as a party of this one's books: its name is its own record's. */
export async function partyOfOther(tx: Tx, institutionId: string, otherId: string): Promise<string> {
  const [made] = await tx
    .insert(bookParty)
    .values({ institutionId, kind: "institution", otherId })
    .onConflictDoNothing()
    .returning({ id: bookParty.id });
  if (made) return made.id;
  const [found] = await tx
    .select({ id: bookParty.id })
    .from(bookParty)
    .where(and(eq(bookParty.institutionId, institutionId), eq(bookParty.otherId, otherId)));
  return found.id;
}

/**
 * The party of somebody picked on the opening list (DR-64), by the value they are picked by: one the books know already,
 * also after they left or by a name typed before people were picked, else somebody offered now. Null for anybody else.
 */
export async function partyPicked(tx: Tx, institutionId: string, person: string): Promise<string | null> {
  const [known] = await tx
    .select({ id: bookParty.id })
    .from(bookParty)
    .where(
      and(
        eq(bookParty.institutionId, institutionId),
        or(
          eq(bookParty.staffId, person),
          and(eq(bookParty.id, person), inArray(bookParty.kind, ["director", "outside"])),
        ),
      ),
    )
    .orderBy(desc(bookParty.isActive));
  if (known) return known.id;
  const offered = (await pickable(tx, institutionId)).some((p) => p.value === person);
  return offered ? partyOfStaff(tx, institutionId, person) : null;
}
