import { asc, eq, inArray } from "drizzle-orm";
import { institutionsFor, institutionsForAny, type Action, type AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { institution, staffAccess, userProfile } from "@/lib/db/schema";

/** The staff member's grants (a role per institution) and whether they are a Super Admin, or null when there is no active profile. */
export async function loadAuthUser(userId: string): Promise<(AuthUser & { fullName: string }) | null> {
  // both at once: this runs on every staff request, and each round trip to the database counts
  const [[profile], rows] = await Promise.all([
    db().select().from(userProfile).where(eq(userProfile.userId, userId)),
    db()
      .select({ institutionId: staffAccess.institutionId, role: staffAccess.role })
      .from(staffAccess)
      .where(eq(staffAccess.userId, userId)),
  ]);
  if (!profile || !profile.isActive) return null;
  return {
    id: profile.userId,
    isActive: profile.isActive,
    superAdmin: profile.role === "super_admin",
    grants: rows,
    institutionIds: [...new Set(rows.map((r) => r.institutionId))],
    fullName: profile.fullName,
  };
}

/** Institutions where the user may do the action (all for a super admin). Every per-institution list filters through this scope. */
export function visibleInstitutions(user: AuthUser, action: Action | readonly Action[]) {
  const ids = Array.isArray(action) ? institutionsForAny(user, action) : institutionsFor(user, action as Action);
  return db()
    .select({ id: institution.id, name: institution.name })
    .from(institution)
    .where(ids ? inArray(institution.id, [...ids]) : undefined)
    .orderBy(asc(institution.name));
}
