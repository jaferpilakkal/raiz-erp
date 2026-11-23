// The lock switch turned on (screen 13: "Switching on asks once, records who unlocked, relocks on save, cancel or
// leaving"). The section opens only once this row is written, so an unlock that ends in Cancel is on record too.
import type { ActionResult } from "@/lib/actions/auth";
import { unlockEvent } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";

export type Unlock = Pick<typeof unlockEvent.$inferInsert, "record" | "recordId" | "academicYearId" | "section">;

/** One row: who unlocked which section of which record, and when. The caller has authorized the actor. */
export async function recordUnlock(actorId: string, u: Unlock): Promise<ActionResult> {
  await withActor(actorId, "unlock", (tx) => tx.insert(unlockEvent).values({ ...u, actorUserId: actorId }));
  return { ok: true };
}
