// How far somebody has read their bell: the one thing it stores (plan M18, decision 13).
import { sql } from "drizzle-orm";
import { bellRead } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";

/** Opening an item reads it and everything older. */
export const readBellTo = (userId: string, at: Date) =>
  withActor(userId, "bell", (tx) =>
    tx
      .insert(bellRead)
      .values({ userId, readTo: at })
      .onConflictDoUpdate({
        target: bellRead.userId,
        set: { readTo: sql`greatest(${bellRead.readTo}, excluded.read_to)` },
      }),
  );
