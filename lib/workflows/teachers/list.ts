// The teachers list of an institution (T2): everyone who holds the Teacher role there, whoever employs them.
// Adding gives the role and taking off ends it; both go through the roles' own functions (DR-56).
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db, type Tx } from "@/lib/db/client";
import { itsPerson, notLeft } from "@/lib/db/hr/staff";
import { staffEmployment, staffMember, userProfile } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import type { AddTeacherInput, TakeOffListInput } from "@/lib/validators/teachers";
import { inviteTeacher } from "@/lib/workflows/hr/login";
import { endRoles, giveTeacherRole } from "@/lib/workflows/masters";
import { staffFail, type StaffResult } from "@/lib/workflows/staff-rules";

const NOT_THERE = staffFail("not_found", "This person is not available to you.");
const LEFT = staffFail("left", "This person has left. HR makes them active again first.");

/** The person's rows, held for the save: HR's leaving takes the first and Masters' role save the second. */
async function lockPerson(tx: Tx, staffId: string) {
  const [m] = await tx
    .select({ userId: staffMember.userId })
    .from(staffMember)
    .where(eq(staffMember.id, staffId))
    .for("update");
  if (m?.userId)
    await tx.select({ id: userProfile.userId }).from(userProfile).where(eq(userProfile.userId, m.userId)).for("update");
  return m;
}

/**
 * Any active person on the staff list, also one the other institution employs. Whoever has a login gets the role
 * (held already: nothing changes); whoever has none is invited with it.
 */
export async function addTeacher(actor: AuthUser, input: AddTeacherInput): Promise<StaffResult> {
  const { institutionId, staffId, email } = input;
  if (!authorize(actor, "teachers.manage", { institutionId }).ok) return NOT_THERE;
  const [m] = await db()
    .select({
      employmentId: staffEmployment.id,
      lastDay: staffEmployment.lastDay,
      userId: staffMember.userId,
      role: userProfile.role,
    })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .leftJoin(userProfile, eq(userProfile.userId, staffMember.userId))
    .where(and(eq(staffEmployment.staffId, staffId), isNotNull(staffEmployment.joinedOn)))
    .orderBy(desc(staffEmployment.joinedOn))
    .limit(1);
  if (!m) return NOT_THERE;
  if (m.lastDay && m.lastDay < today()) return LEFT;
  if (m.role === "super_admin") return staffFail("super_admin", "A Super Admin works everywhere and is not listed.");
  if (!m.userId) return inviteTeacher(actor, m.employmentId, institutionId, email);
  return withActor(actor.id, "teachers", async (tx) => {
    const held = await lockPerson(tx, staffId);
    const [here] = await tx
      .select({ id: staffMember.id })
      .from(staffMember)
      .where(and(eq(staffMember.id, staffId), notLeft(today())));
    if (!held?.userId || !here) return LEFT;
    await giveTeacherRole(tx, held.userId, institutionId);
    return { ok: true };
  });
}

/** The role there goes and the class with it; other roles, the login, remarks and leave stay. */
export async function takeOffList(actor: AuthUser, input: TakeOffListInput): Promise<StaffResult> {
  const { institutionId, staffId } = input;
  if (!authorize(actor, "teachers.manage", { institutionId }).ok) return NOT_THERE;
  return withActor(actor.id, "teachers", async (tx) => {
    const m = await lockPerson(tx, staffId);
    const gone = m?.userId ? await endRoles(tx, m.userId, institutionId, today(), "teacher") : 0;
    return gone ? { ok: true } : NOT_THERE;
  });
}
