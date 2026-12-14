// Login and roles of a staff record (H3), given by whoever may give them today (ADR-040). Without a role there is no login.
import { and, eq, isNull } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { staffMember, userProfile } from "@/lib/db/schema";
import type { StaffAccessInput } from "@/lib/validators/masters";
import { inviteStaff } from "@/lib/workflows/inviteStaff";
import { saveStaffAccess } from "@/lib/workflows/masters";
import { staffFail, type StaffResult } from "@/lib/workflows/staff-rules";

/** The first role invites the person by email; after that the same login gets and loses roles. */
export async function saveStaffLogin(
  actor: AuthUser,
  staffId: string,
  grants: StaffAccessInput["grants"],
): Promise<StaffResult> {
  const [m] = await db()
    .select({
      name: staffMember.fullName,
      email: staffMember.email,
      joinedOn: staffMember.joinedOn,
      lastDay: staffMember.lastDay,
      userId: staffMember.userId,
      role: userProfile.role,
    })
    .from(staffMember)
    .leftJoin(userProfile, eq(userProfile.userId, staffMember.userId))
    .where(eq(staffMember.id, staffId));
  if (!m?.joinedOn) return staffFail("not_found", "This person is not available to you.");
  if (m.lastDay && m.lastDay < today()) return staffFail("left", "This person has left. Make them active again first.");
  if (m.role === "super_admin")
    return staffFail("super_admin", "A Super Admin works everywhere. That is changed in Masters, Staff access.");
  if (m.userId) return saveStaffAccess(actor, { userId: m.userId, superAdmin: false, grants }, { mayEnd: true });
  if (!grants.length) return { ok: true };
  if (!m.email) return staffFail("no_email", "A login needs an email. Add it under Person first.");
  const r = await inviteStaff(actor, { email: m.email, fullName: m.name, superAdmin: false, grants }, async (tx, userId) => {
    const linked = await tx
      .update(staffMember)
      .set({ userId })
      .where(and(eq(staffMember.id, staffId), isNull(staffMember.userId)))
      .returning({ id: staffMember.id });
    if (!linked.length) throw new Error("This person has a login already. Reload the page.");
  }); // prettier-ignore
  if (r.ok) return { ok: true };
  return r.error.code === "already_invited"
    ? staffFail("email_in_use", "That email already has a login. If it is theirs, the super admin joins the two in HR setup.") // prettier-ignore
    : { ok: false, error: r.error };
}
