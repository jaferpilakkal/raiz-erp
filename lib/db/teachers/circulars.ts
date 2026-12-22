// Circulars for parents and for teachers (T5, T11; decision 9).
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { circular } from "@/lib/db/schema";

/** The institution a circular was posted in; null for an unknown one. */
export async function circularInstitution(id: string): Promise<string | null> {
  const [r] = await db().select({ at: circular.institutionId }).from(circular).where(eq(circular.id, id));
  return r?.at ?? null;
}
