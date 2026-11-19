import { asc, eq, inArray } from "drizzle-orm";
import { institutionsFor, type AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { institution, staffAccess, userProfile } from "@/lib/db/schema";

/** The staff member's role and institution scope, or null when there is no active profile. */
export async function loadAuthUser(userId: string): Promise<(AuthUser & { fullName: string }) | null> {
  // both at once: this runs on every staff request, and each round trip to the database counts
  const [[profile], rows] = await Promise.all([
    db().select().from(userProfile).where(eq(userProfile.userId, userId)),
    db().select({ id: staffAccess.institutionId }).from(staffAccess).where(eq(staffAccess.userId, userId)),
  ]);
  if (!profile || !profile.isActive) return null;
  return {
    id: profile.userId,
    role: profile.role,
    isActive: profile.isActive,
    institutionIds: rows.map((r) => r.id),
    fullName: profile.fullName,
  };
}

/** Institutions the user works in (all for a super admin). Every per-institution list filters through this scope. */
export function visibleInstitutions(user: AuthUser) {
  const ids = institutionsFor(user);
  return db()
    .select({ id: institution.id, name: institution.name })
    .from(institution)
    .where(ids ? inArray(institution.id, [...ids]) : undefined)
    .orderBy(asc(institution.name));
}
