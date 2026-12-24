import { eq, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { application } from "@/lib/db/schema";

/** Locks the form row for the rest of the transaction: every workflow on one form runs one at a time. */
export async function lockForm(tx: Tx, id: string) {
  const [a] = await tx.select().from(application).where(eq(application.id, id)).for("update");
  return a;
}
export type Form = NonNullable<Awaited<ReturnType<typeof lockForm>>>;

/**
 * Serialises everything that may give out one admission number (ADR-015). approveApplication (M5) must call this,
 * after locking the form row, before it creates a student; bulk approve must lock in a fixed order (sorted numbers).
 */
export async function lockAdmissionNo(tx: Tx, no: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`admission_no:${no}`}))`);
}

/** Postgres error code and constraint, through postgres.js and drizzle's wrapper. */
export function pgError(e: unknown) {
  const err = e as { code?: string; constraint_name?: string; cause?: { code?: string; constraint_name?: string } };
  return { code: err.cause?.code ?? err.code, constraint: err.cause?.constraint_name ?? err.constraint_name ?? "" };
}
