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
 */
export const POOL_OPTIONS = {
  prepare: false,
  max: 5,
  idle_timeout: 20,
  max_lifetime: 300,
  connect_timeout: 10,
} as const;

function create() {
  const sql = postgres(env().DATABASE_URL, POOL_OPTIONS);
  return drizzle(sql, { schema });
}

/** Server-only. Reads may use this; every write must go through withActor. */
export function db() {
  return (_db ??= create());
}

export type Db = ReturnType<typeof db>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
