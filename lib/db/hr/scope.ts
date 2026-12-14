import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { staffMember } from "@/lib/db/schema";

/** The institution that employs a person; null when there is no such record. */
export const staffInstitution = async (staffId: string): Promise<string | null> =>
  (await db().select({ id: staffMember.institutionId }).from(staffMember).where(eq(staffMember.id, staffId)))[0]?.id ??
  null;
