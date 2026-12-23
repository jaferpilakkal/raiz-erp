import { eq } from "drizzle-orm";
import { db, type Tx } from "@/lib/db/client";
import { family, student } from "@/lib/db/schema";

/** A family of its own for a pupil a test makes directly (students otherwise come only from approval). */
export async function newFamily(
  over: Partial<typeof family.$inferInsert> = {},
  exec: ReturnType<typeof db> | Tx = db(),
) {
  const [f] = await exec.insert(family).values(over).returning({ id: family.id });
  return f!.id;
}

export const familyOf = async (studentId: string) =>
  (await db().select({ id: student.familyId }).from(student).where(eq(student.id, studentId)))[0]!.id;
