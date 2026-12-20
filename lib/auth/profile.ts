import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { institutionsFor, institutionsForAny, type Action, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { itsPerson } from "@/lib/db/hr/staff";
import { employmentOn } from "@/lib/hr/days";
import { institution, staffAccess, staffEmployment, staffMember, userProfile } from "@/lib/db/schema";

/**
 * The staff member's grants (a role per institution) and whether they are a Super Admin. Null when there is no active
 * profile, neither a role nor an employment (one with only an employment opens My page, B4), or nobody employs them any
 * more (plan M18, decision 11); a Super Admin's login never ends with an employment (B5).
 */
export async function loadAuthUser(
  userId: string,
): Promise<(AuthUser & { fullName: string; employmentId: string | null }) | null> {
  // both at once: this runs on every staff request, and each round trip to the database counts
  const [own, rows] = await Promise.all([
    db()
      .select({
        id: userProfile.userId,
        fullName: userProfile.fullName,
        role: userProfile.role,
        isActive: userProfile.isActive,
        employmentId: staffEmployment.id,
        joinedOn: staffEmployment.joinedOn,
        lastDay: staffEmployment.lastDay,
      })
      .from(userProfile)
      .leftJoin(staffMember, eq(staffMember.userId, userProfile.userId))
      .leftJoin(staffEmployment, and(itsPerson, isNotNull(staffEmployment.joinedOn)))
      .where(eq(userProfile.userId, userId)),
    db()
      .select({ institutionId: staffAccess.institutionId, role: staffAccess.role })
      .from(staffAccess)
      .where(eq(staffAccess.userId, userId)),
  ]);
  const [profile] = own;
  if (!profile || !profile.isActive) return null;
  const superAdmin = profile.role === "super_admin";
  const at = employmentOn(own.flatMap((e) => (e.joinedOn ? [{ ...e, joinedOn: e.joinedOn }] : [])), today()); // prettier-ignore
  if (!superAdmin && !rows.length && !at) return null;
  if (!superAdmin && at?.lastDay && at.lastDay < today()) return null;
  return {
    id: profile.id,
    isActive: profile.isActive,
    superAdmin,
    grants: rows,
    institutionIds: [...new Set(rows.map((r) => r.institutionId))],
    fullName: profile.fullName,
    employmentId: at?.employmentId ?? null,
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
