// What a family has opened (P8): the only writer of `family_circular_read`. The caller has checked that the family may
// see the circular.
import { familyCircularRead } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";

export async function readFamilyCircular(userId: string, familyId: string, circularId: string): Promise<void> {
  await withActor(userId, "family", (tx) =>
    tx.insert(familyCircularRead).values({ circularId, familyId }).onConflictDoNothing(),
  );
}
