// Who "a person" is in the books until the HR portal brings the full staff list (plan M17, decision 9).
import { and, asc, eq } from "drizzle-orm";
import type { Db, Tx } from "@/lib/db/client";
import { staffAccess, userProfile } from "@/lib/db/schema";

/** The institution's active staff logins, by name. */
export const peopleWithLogin = (q: Db | Tx, institutionId: string) =>
  q
    .selectDistinct({ userId: userProfile.userId, name: userProfile.fullName })
    .from(userProfile)
    .innerJoin(staffAccess, eq(staffAccess.userId, userProfile.userId))
    .where(and(eq(staffAccess.institutionId, institutionId), eq(userProfile.isActive, true)))
    .orderBy(asc(userProfile.fullName));
