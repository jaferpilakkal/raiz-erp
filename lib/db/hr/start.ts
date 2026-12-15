// Once, when HR starts (H13): today's logins and class teachers' names, each to be joined to its staff record.
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { pgSchema, text, uuid } from "drizzle-orm/pg-core";
import { ROLE_LABEL } from "@/lib/authz";
import { db, type Db, type Tx } from "@/lib/db/client";
import { division, hrStart, institution, staffAccess, staffMember, userProfile } from "@/lib/db/schema";

const authUsers = pgSchema("auth").table("users", { id: uuid("id").primaryKey(), email: text("email") });

/** The list is confirmed: from then on every login starts from a staff record. */
export const hrStarted = async (q: Db | Tx = db()) => (await q.select({ one: hrStart.one }).from(hrStart)).length > 0;

/** A login that may be given no role: HR has started and no staff record has it. The database refuses it too. */
export const withoutRecord = async (userId: string, q: Db | Tx = db()) =>
  (await hrStarted(q)) &&
  !(await q.select({ id: staffMember.id }).from(staffMember).where(eq(staffMember.userId, userId))).length;

export async function joinList(q: Db | Tx = db()) {
  const held = await q
    .select({ userId: userProfile.userId, name: userProfile.fullName, email: authUsers.email, role: staffAccess.role })
    .from(staffAccess)
    .innerJoin(userProfile, eq(userProfile.userId, staffAccess.userId))
    .innerJoin(authUsers, eq(authUsers.id, staffAccess.userId))
    .leftJoin(staffMember, and(eq(staffMember.userId, staffAccess.userId), isNotNull(staffMember.joinedOn)))
    .where(isNull(staffMember.id))
    .orderBy(asc(userProfile.fullName), asc(userProfile.userId), asc(staffAccess.role));
  const logins = new Map<string, { userId: string; name: string; email: string | null; roles: string }>();
  for (const { role, ...l } of held) {
    const roles = logins.get(l.userId)?.roles.split(", ") ?? [];
    logins.set(l.userId, { ...l, roles: [...new Set([...roles, ROLE_LABEL[role]])].join(", ") });
  }
  const names = await q
    .select({ id: staffMember.id, name: staffMember.fullName, institutionId: staffMember.institutionId })
    .from(staffMember)
    .where(and(isNull(staffMember.joinedOn), isNull(staffMember.userId), eq(staffMember.isActive, true)))
    .orderBy(asc(staffMember.fullName), asc(staffMember.id));
  const divisions = names.length
    ? await q
        .selectDistinct({ teacherId: division.classTeacherId, name: division.name })
        .from(division)
        .where(
          inArray(
            division.classTeacherId,
            names.map((n) => n.id),
          ),
        ) // prettier-ignore
        .orderBy(asc(division.name))
    : [];
  const records = await q
    .select({
      id: staffMember.id,
      name: staffMember.fullName,
      email: staffMember.email,
      userId: staffMember.userId,
      institutionId: staffMember.institutionId,
      institution: institution.name,
    })
    .from(staffMember)
    .innerJoin(institution, eq(institution.id, staffMember.institutionId))
    .where(and(isNotNull(staffMember.joinedOn), isNull(staffMember.lastDay)))
    .orderBy(asc(institution.name), asc(sql`lower(${staffMember.fullName})`));
  return {
    logins: [...logins.values()],
    names: names.map((n) => ({
      ...n,
      divisions: divisions.filter((d) => d.teacherId === n.id).map((d) => d.name).join(", "), // prettier-ignore
    })),
    records,
  };
}
