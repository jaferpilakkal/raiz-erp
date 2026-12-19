// Who "a person" is in the books: somebody on the staff list (plan M18, decision 9).
import { and, asc, eq, exists, inArray, isNotNull, or, sql } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import type { Db, Tx } from "@/lib/db/client";
import { employedOn, itsPerson, notLeft } from "@/lib/db/hr/staff";
import { staffAccess, staffEmployment, staffMember, userProfile } from "@/lib/db/schema";

/**
 * Who an institution's books can name: the people it employs, and whoever has a login there. `id` is the person's,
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
      or(
        exists(
          q
            .select({ one: sql`1` })
            .from(staffEmployment)
            .where(
              and(
                itsPerson,
                eq(staffEmployment.institutionId, institutionId),
                isNotNull(staffEmployment.joinedOn),
                employedOn(today()),
              ),
            ),
        ),
        and(
          notLeft(today()),
          eq(userProfile.isActive, true),
          inArray(
            userProfile.userId,
            q.select({ id: staffAccess.userId }).from(staffAccess).where(eq(staffAccess.institutionId, institutionId)),
          ),
        ),
      ),
    )
    .orderBy(asc(sql`name`));
