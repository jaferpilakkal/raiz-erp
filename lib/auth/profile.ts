import { asc, eq, inArray } from "drizzle-orm";
import { institutionsFor, institutionsForAny, type Action, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { institution, staffAccess, staffMember, userProfile } from "@/lib/db/schema";

/**
 * The staff member's grants (a role per institution) and whether they are a Super Admin. Null when there is no active
 * profile, no role at all, or their last working day is over (HR, plan M18 decision 11).
 */
export async function loadAuthUser(
  userId: string,
): Promise<(AuthUser & { fullName: string; staffId: string | null }) | null> {
  // both at once: this runs on every staff request, and each round trip to the database counts
  const [[profile], rows] = await Promise.all([
    db()
      .select({
        id: userProfile.userId,
        fullName: userProfile.fullName,
        role: userProfile.role,
        isActive: userProfile.isActive,
        staffId: staffMember.id,
        lastDay: staffMember.lastDay,
      })
      .from(userProfile)
      .leftJoin(staffMember, eq(staffMember.userId, userProfile.userId))
      .where(eq(userProfile.userId, userId)),
    db()
      .select({ institutionId: staffAccess.institutionId, role: staffAccess.role })
      .from(staffAccess)
      .where(eq(staffAccess.userId, userId)),
  ]);
  if (!profile || !profile.isActive) return null;
  const superAdmin = profile.role === "super_admin";
  if (!superAdmin && !rows.length) return null;
  if (profile.lastDay && profile.lastDay < today()) return null;
  return {
    id: profile.id,
    isActive: profile.isActive,
    superAdmin,
    grants: rows,
    institutionIds: [...new Set(rows.map((r) => r.institutionId))],
    fullName: profile.fullName,
    staffId: profile.staffId,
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
