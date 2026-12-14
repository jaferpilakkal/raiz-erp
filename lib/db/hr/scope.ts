// The institution an HR screen is about: each employs and pays its own people (plan M18).
import { asc, eq, inArray } from "drizzle-orm";
import { institutionsFor, may, type Action, type AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { institution, staffMember } from "@/lib/db/schema";

export type HrOf = { id: string; name: string };

/** The institutions whose HR the user may see and the one chosen (`?institution=`, else the first); null for nobody's. */
export async function hrScope(
  user: AuthUser,
  chosen?: string,
  action: Action = "hr.read",
): Promise<{ all: HrOf[]; one: HrOf } | null> {
  if (!may(user, action)) return null;
  const ids = institutionsFor(user, action);
  const all = await db()
    .select({ id: institution.id, name: institution.name })
    .from(institution)
    .where(ids ? inArray(institution.id, [...ids]) : undefined)
    .orderBy(asc(institution.name));
  return all.length ? { all, one: all.find((i) => i.id === chosen) ?? all[0] } : null;
}

/** The institution that employs a person; null when there is no such record. */
export const staffInstitution = async (staffId: string): Promise<string | null> =>
  (await db().select({ id: staffMember.institutionId }).from(staffMember).where(eq(staffMember.id, staffId)))[0]?.id ??
  null;
