import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "./client";

/**
 * Fixed-window limiter in Postgres (ADR-011). One atomic upsert per call, so concurrent requests cannot both read the
 * same count. Returns true while the caller is within `max` hits per `windowSeconds`.
 * shortcut: fixed window allows up to 2×max across a window edge; the keys are IP hashes, so no raw IP is stored.
 */
export async function rateLimit(scope: string, who: string, max: number, windowSeconds: number): Promise<boolean> {
  const key = `${scope}:${createHash("sha256").update(who).digest("hex").slice(0, 32)}`;
  const rows = await db().execute<{ hits: number }>(sql`
    insert into rate_limit (key, window_start, hits) values (${key}, now(), 1)
    on conflict (key) do update set
      hits = case when rate_limit.window_start < now() - make_interval(secs => ${windowSeconds}) then 1 else rate_limit.hits + 1 end,
      window_start = case when rate_limit.window_start < now() - make_interval(secs => ${windowSeconds}) then now() else rate_limit.window_start end
    returning hits`);
  // keep the table to roughly a day of callers; a stale counter is worth nothing
  await db().execute(sql`delete from rate_limit where window_start < now() - interval '1 day'`);
  return rows[0].hits <= max;
}
