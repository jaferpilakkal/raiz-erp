// The position stream (decision 12). No actor and no audit: a position is not a record, nobody signed in sends it, and
// the guard test lets this file alone write past `withActor`, and only `bus_position`.
import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { busPosition } from "@/lib/db/schema";
import { KEPT_DAYS, type Position } from "@/lib/transport/positions";

/** One insert, in no transaction of its own: a position sent twice is kept once. */
export async function keepPosition(busId: string, position: Position): Promise<void> {
  await db()
    .insert(busPosition)
    .values({ busId, ...position })
    .onConflictDoNothing();
}

/** The daily run: what is older than 30 days goes, some at a time so that no statement runs long. */
export async function deleteOldPositions(batch = 10_000): Promise<void> {
  for (;;) {
    const gone = await db().execute(sql`
      delete from ${busPosition} where ctid in (
        select ctid from ${busPosition}
        where at < now() - make_interval(days => ${KEPT_DAYS}) limit ${batch}
      )`);
    if (gone.count < batch) return;
  }
}
