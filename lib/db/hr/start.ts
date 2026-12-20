// Once, when HR starts (H13): today's logins and class teachers' names, each to be joined to its staff record.
import { and, asc, eq, inArray, isNotNull, isNull, notExists, sql } from "drizzle-orm";
import { pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { ROLE_LABEL } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db, type Db, type Tx } from "@/lib/db/client";
import {
  division,
  hrStart,
  institution,
  staffAccess,
  staffEmployment,
  staffMember,
  userProfile,
} from "@/lib/db/schema";
import { employedOn, itsPerson } from "./staff";

/** Supabase Auth's own table, only read here; `emailConfirmedAt` is empty until an invitation is accepted. */
export const authUsers = pgSchema("auth").table("users", {
  id: uuid("id").primaryKey(),
  email: text("email"),
  emailConfirmedAt: timestamp("email_confirmed_at", { withTimezone: true }),
});

/** The list is confirmed: from then on every login starts from a staff record. */
export const hrStarted = async (q: Db | Tx = db()) => (await q.select({ one: hrStart.one }).from(hrStart)).length > 0;

/** Whether one of the institutions employs a login's person now (null: it has no staff record), and whether HR has started. */
export async function standing(userId: string, q: Db | Tx = db()) {
  const [{ employed }] = await q
    .select({ employed: sql<boolean | null>`bool_or(${employedOn(today())})` })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .where(and(eq(staffMember.userId, userId), isNotNull(staffEmployment.joinedOn)));
  return { employed, started: await hrStarted(q) };
}

/**
 * The logins without a staff record and the names HR knows nobody by: until HR starts, every one of them with a role;
 * after it, whichever is left or came since, a Super Admin's too. Every id in it is a person's: the join gives the
 * person their login and their classes.
 */
export async function joinList(q: Db | Tx = db()) {
  const started = await hrStarted(q);
  const held = await q
    .select({
      userId: userProfile.userId,
      name: userProfile.fullName,
      email: authUsers.email,
      own: userProfile.role,
      role: staffAccess.role,
    })
    .from(userProfile)
    .innerJoin(authUsers, eq(authUsers.id, userProfile.userId))
    .leftJoin(staffAccess, eq(staffAccess.userId, userProfile.userId))
    .where(
      and(
        started ? eq(userProfile.isActive, true) : isNotNull(staffAccess.role),
        notExists(
          q
            .select({ one: sql`1` })
            .from(staffEmployment)
            .innerJoin(staffMember, itsPerson)
            .where(and(eq(staffMember.userId, userProfile.userId), isNotNull(staffEmployment.joinedOn))),
        ),
      ),
    )
    .orderBy(asc(userProfile.fullName), asc(userProfile.userId), asc(staffAccess.role));
  const logins = new Map<string, { userId: string; name: string; email: string | null; roles: string }>();
  for (const { role, own, ...l } of held) {
    const roles = logins.get(l.userId)?.roles.split(", ") ?? [];
    const is = own === "super_admin" ? own : role;
    logins.set(l.userId, { ...l, roles: [...new Set([...roles, is ? ROLE_LABEL[is] : "no role"])].join(", ") });
  }
  const names = await q
    .select({ id: staffMember.id, name: staffMember.fullName, institutionId: staffEmployment.institutionId })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .where(and(isNull(staffEmployment.joinedOn), isNull(staffMember.userId), eq(staffEmployment.isActive, true)))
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
      institutionId: staffEmployment.institutionId,
      institution: institution.name,
    })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .innerJoin(institution, eq(institution.id, staffEmployment.institutionId))
    .where(and(isNotNull(staffEmployment.joinedOn), isNull(staffEmployment.lastDay)))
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
