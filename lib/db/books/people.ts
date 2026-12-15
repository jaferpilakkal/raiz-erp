// Who "a person" is in the books: somebody on the staff list (plan M18, decision 9).
import { and, asc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import type { Db, Tx } from "@/lib/db/client";
import { employedOn } from "@/lib/db/hr/staff";
import { staffAccess, staffMember, userProfile } from "@/lib/db/schema";

/**
 * Who an institution's books can name: the people it employs, and whoever has a login there. `id` is the staff record's,
 * or the login's while HR has not joined it to one.
 */
export const peopleOf = (q: Db | Tx, institutionId: string) =>
  q
    .select({
      id: sql<string>`coalesce(${staffMember.id}, ${userProfile.userId})`,
      name: sql<string>`coalesce(${staffMember.fullName}, ${userProfile.fullName})`.as("name"),
    })
    .from(staffMember)
    .fullJoin(userProfile, eq(userProfile.userId, staffMember.userId))
    .where(
      and(
        employedOn(today()),
        or(
          and(eq(staffMember.institutionId, institutionId), isNotNull(staffMember.joinedOn)),
          and(
            eq(userProfile.isActive, true),
            inArray(
              userProfile.userId,
              q
                .select({ id: staffAccess.userId })
                .from(staffAccess)
                .where(eq(staffAccess.institutionId, institutionId)),
            ),
          ),
        ),
      ),
    )
    .orderBy(asc(sql`name`));
