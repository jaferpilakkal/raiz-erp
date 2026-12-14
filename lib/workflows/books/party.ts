// Who a bill, a debt or a deposit is with. One list per institution, so a name is typed once and found again.
import { and, eq, notInArray, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { bookParty } from "@/lib/db/schema";
import { peopleOf } from "@/lib/db/books/people";
import { recordOf } from "@/lib/workflows/hr/record";

/** The party of this name, added when it is new; letter case does not count. */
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
  const staffId = await recordOf(tx, institutionId, person);
  const [made] = await tx
    .insert(bookParty)
    .values({ institutionId, kind: "staff", staffId })
    .onConflictDoNothing()
    .returning({ id: bookParty.id });
  if (made) return made.id;
  const [found] = await tx
    .select({ id: bookParty.id })
    .from(bookParty)
    .where(and(eq(bookParty.institutionId, institutionId), eq(bookParty.staffId, staffId)));
  return found.id;
}

/** HR joined somebody's login to their full record: their book goes there, unless that record has one of its own. */
export const movePartyTo = (tx: Tx, from: string, to: string) =>
  tx
    .update(bookParty)
    .set({ staffId: to })
    .where(
      and(
        eq(bookParty.staffId, from),
        notInArray(
          bookParty.institutionId,
          tx.select({ id: bookParty.institutionId }).from(bookParty).where(eq(bookParty.staffId, to)),
        ),
      ),
    );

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

/** A person typed by name on the opening list: somebody on the staff list when there is one, else a name on the list. */
export async function personNamed(tx: Tx, institutionId: string, name: string): Promise<string> {
  const staff = (await peopleOf(tx, institutionId)).find((p) => p.name.toLowerCase() === name.toLowerCase());
  return staff ? partyOfStaff(tx, institutionId, staff.id) : partyNamed(tx, institutionId, name);
}
