// How far a family has read its bell (P9): the one thing the bell stores, as `lib/workflows/bell.ts` for staff. The only
// writer of `family_bell_read`.
import { sql } from "drizzle-orm";
import { familyBellRead } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";

/** Opening an item reads it and everything older. */
export const readFamilyBellTo = (userId: string, familyId: string, at: Date) =>
  withActor(userId, "bell", (tx) =>
    tx
      .insert(familyBellRead)
      .values({ familyId, readTo: at })
      .onConflictDoUpdate({
        target: familyBellRead.familyId,
        set: { readTo: sql`greatest(${familyBellRead.readTo}, excluded.read_to)` },
      }),
  );
