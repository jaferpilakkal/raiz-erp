import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/lib/env";
import * as schema from "./schema";

let _db: ReturnType<typeof create> | undefined;

/**
 * prepare:false is required for the Supabase transaction pooler (port 6543).
 * The rest keeps a frozen serverless instance from reusing a socket the pooler already closed,
 * which otherwise waits until Vercel's 300 s limit: sockets expire when idle (seconds) and by age
 * (seconds), a dead host fails the connect fast, and the pool stays small (the pooler shares).
 * max is 3 because every staff page runs the bell (~25 queries at once since HR, ~8 more an institution for a coordinator); with 10 sockets that was a
 * burst of fresh pooler connections, and some of those stalled after their first Parse until the 300 s limit.
 * Extra queries now wait in this pool instead.
 * idle_timeout is short because attachDatabasePool keeps the instance awake that long after its last query: Vercel
 * freezes an instance between requests, and a frozen instance's timers stop, so without it its sockets held the
 * session pooler's seats for many minutes (21 Dec 2026: every page 500, `EMAXCONNSESSION`).
 * max_pipeline is 1 because Supavisor in transaction mode (6543) wedges on pipelined queries: postgres.js sends up to
 * 100 on one socket by default, the backend then waits in ClientRead until Vercel's 300 s limit (16 and 21 Dec 2026;
 * postgres.js README "Connection poolers"). query_timeout is the backstop: a pooler that stops answering fails the
 * query in seconds and the pool connects again, instead of the page hanging.
 */
export const POOL_OPTIONS = {
  prepare: false,
  max: 3,
  idle_timeout: 5,
  max_lifetime: 300,
  connect_timeout: 10,
  max_pipeline: 1,
  query_timeout: 20,
} as const;

function create() {
  const sql = postgres(env().DATABASE_URL, POOL_OPTIONS);
  attachDatabasePool(sql); // does nothing outside a Vercel function
  return drizzle(sql, { schema });
}

/** Server-only. Reads may use this; every write must go through withActor. */
export function db() {
  return (_db ??= create());
}

export type Db = ReturnType<typeof db>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
