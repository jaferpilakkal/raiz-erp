import { sql } from "drizzle-orm";
import { db, type Tx } from "./client";

/**
 * Runs fn in one transaction with the actor set, so the audit trigger records who changed what.
 * actorId is null for system / public-form writes; reason is free text ('unlock', 'public_form', ...).
 */
export async function withActor<T>(
  actorId: string | null,
  reason: string | null,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db().transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.actor_id', ${actorId ?? ""}, true), set_config('app.reason', ${reason ?? ""}, true)`,
    );
    return fn(tx);
  });
}
