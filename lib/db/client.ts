import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/lib/env";
import * as schema from "./schema";

let _db: ReturnType<typeof create> | undefined;

function create() {
  // prepare:false is required for the Supabase transaction pooler (port 6543).
  const sql = postgres(env().DATABASE_URL, { prepare: false });
  return drizzle(sql, { schema });
}

/** Server-only. Reads may use this; every write must go through withActor. */
export function db() {
  return (_db ??= create());
}

export type Db = ReturnType<typeof db>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
