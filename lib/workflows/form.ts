import { eq } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { application } from "@/lib/db/schema";

/** Locks the form row for the rest of the transaction: every workflow on one form runs one at a time. */
export async function lockForm(tx: Tx, id: string) {
  const [a] = await tx.select().from(application).where(eq(application.id, id)).for("update");
  return a;
}
export type Form = NonNullable<Awaited<ReturnType<typeof lockForm>>>;

/** Postgres error code and constraint, through postgres.js and drizzle's wrapper. */
export function pgError(e: unknown) {
  const err = e as { code?: string; constraint_name?: string; cause?: { code?: string; constraint_name?: string } };
  return { code: err.cause?.code ?? err.code, constraint: err.cause?.constraint_name ?? err.constraint_name ?? "" };
}
