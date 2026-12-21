// Login and roles of a staff record (H3): the login is the person's (B4). Whoever gives roles today gives them here
// (ADR-040); HR invites somebody without a role, whose login then opens only My page.
import { and, eq, inArray, isNull } from "drizzle-orm";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db, type Tx } from "@/lib/db/client";
import { itsPerson, notLeft } from "@/lib/db/hr/staff";
import { authUsers } from "@/lib/db/hr/start";
import { staffAccess, staffEmployment, staffMember, userProfile } from "@/lib/db/schema";
import type { StaffAccessInput } from "@/lib/validators/masters";
import { fail, type Refusal } from "@/lib/workflows/books/run";
import { inviteStaff, LinkRefused } from "@/lib/workflows/inviteStaff";
import { saveStaffAccess } from "@/lib/workflows/masters";
import { staffFail, type StaffResult } from "@/lib/workflows/staff-rules";

type Grants = StaffAccessInput["grants"];

const loginRecord = async (employmentId: string) => {
  const [m] = await db()
    .select({
      staffId: staffMember.id,
      name: staffMember.fullName,
      email: staffMember.email,
      joinedOn: staffEmployment.joinedOn,
      lastDay: staffEmployment.lastDay,
      userId: staffMember.userId,
      role: userProfile.role,
    })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .leftJoin(userProfile, eq(userProfile.userId, staffMember.userId))
    .where(eq(staffEmployment.id, employmentId));
  if (!m?.joinedOn) return fail("not_found", "This person is not available to you.");
  if (m.lastDay && m.lastDay < today()) return fail("left", "This person has left. Make them active again first.");
  return { ok: true as const, m };
};
type LoginRecord = Extract<Awaited<ReturnType<typeof loginRecord>>, { m: unknown }>["m"];

/** The person's first login: the invitation goes to the email on their record. */
async function invite(actor: AuthUser, m: LoginRecord, grants: Grants, teacherAt?: string): Promise<StaffResult> {
  if (!m.email) return staffFail("no_email", "A login needs an email. Add it under Person first.");
  const r = await inviteStaff(actor, { email: m.email, fullName: m.name, superAdmin: false, grants }, async (tx, userId) => {
    // HR's leaving locks this row too: one that was saved since the check above is seen here
    await tx.select({ id: staffMember.id }).from(staffMember).where(eq(staffMember.id, m.staffId)).for("update");
    const [here] = await tx.select({ id: staffMember.id }).from(staffMember).where(and(eq(staffMember.id, m.staffId), notLeft(today()))); // prettier-ignore
    if (!here) throw new LinkRefused("This person has left. Make them active again first.");
    const linked = await tx
      .update(staffMember)
      .set({ userId })
      .where(and(eq(staffMember.id, m.staffId), isNull(staffMember.userId)))
      .returning({ id: staffMember.id });
    if (!linked.length) throw new LinkRefused("This person has a login already. Reload the page.");
  }, teacherAt); // prettier-ignore
  if (r.ok) return { ok: true };
  return r.error.code === "already_invited"
    ? staffFail("email_in_use", "That email already has a login. If it is theirs, the Super Admin joins the two in HR setup.") // prettier-ignore
    : { ok: false, error: r.error };
}

/** The first role invites the person by email; after that the same login gets and loses roles. */
export async function saveStaffLogin(actor: AuthUser, employmentId: string, grants: Grants): Promise<StaffResult> {
  const r = await loginRecord(employmentId);
  if (!r.ok) return r;
  if (r.m.role === "super_admin")
    return staffFail("super_admin", "A Super Admin works everywhere. That is changed in Masters, Staff access.");
  if (r.m.userId) return saveStaffAccess(actor, { userId: r.m.userId, superAdmin: false, grants });
  return grants.length ? invite(actor, r.m, grants) : { ok: true };
}

/** Invite to a login without a role (H3): it opens only My page, and a role given later opens their work too. */
export async function inviteToLogin(actor: AuthUser, employmentId: string): Promise<StaffResult> {
  const r = await loginRecord(employmentId);
  if (!r.ok) return r;
  if (r.m.userId) return staffFail("has_login", "This person has a login already. Reload the page.");
  return invite(actor, r.m, []);
}

/**
 * Add teacher for somebody without a login (T2, gap 14). The email is typed and must be the record's: it is the address
 * they sign in with, so only HR puts one on a record.
 */
export async function inviteTeacher(
  actor: AuthUser,
  employmentId: string,
  institutionId: string,
  typed: string | null,
): Promise<StaffResult> {
  if (!authorize(actor, "teachers.manage", { institutionId }).ok)
    return staffFail("not_found", "This person is not available to you.");
  const r = await loginRecord(employmentId);
  if (!r.ok) return r;
  if (r.m.userId) return staffFail("has_login", "This person has a login already. Reload the page.");
  if (!r.m.email) return staffFail("no_email", "Their staff record has no email. Ask HR to add it first.");
  if (!typed) return staffFail("no_email", "A login needs an email.");
  if (r.m.email.toLowerCase() !== typed)
    return staffFail("other_email", "That is not the email on their staff record. Ask HR.");
  return invite(actor, r.m, [], institutionId);
}

/**
 * Whoever holds a sign-in address can set a new password with it, so an admin's is changed only by whoever could make
 * that admin (ADR-040), or by the admin on their own record.
 */
async function mayChangeEmail(tx: Tx, actorId: string, userId: string) {
  const held = await tx
    .select({ userId: userProfile.userId, own: userProfile.role, adminOf: staffAccess.institutionId })
    .from(userProfile)
    .leftJoin(staffAccess, and(eq(staffAccess.userId, userProfile.userId), eq(staffAccess.role, "institution_admin")))
    .where(inArray(userProfile.userId, [actorId, userId]));
  const of = (id: string) => held.filter((h) => h.userId === id);
  const isSuper = (id: string) => of(id).some((h) => h.own === "super_admin");
  if (actorId === userId || isSuper(actorId)) return true;
  return !isSuper(userId) && of(userId).every((h) => !h.adminOf || of(actorId).some((a) => a.adminOf === h.adminOf));
}

/**
 * The person's record is the source of their login's name and sign-in email (ADR-049). Last in the save: a refusal here
 * undoes the rest.
 * shortcut: a connection lost right after it leaves the login on the new email and the record on the old one; saving
 * the person once more puts that right.
 */
export async function keepLogin(
  tx: Tx,
  actorId: string,
  userId: string,
  { fullName, email }: { fullName: string; email: string | null },
): Promise<Refusal | null> {
  await tx.update(userProfile).set({ fullName }).where(eq(userProfile.userId, userId));
  const [login] = await tx.select().from(authUsers).where(eq(authUsers.id, userId));
  if (login.email?.toLowerCase() === email?.toLowerCase()) return null;
  if (!email) return fail("login_email", "They sign in with this email, so it cannot be left empty.");
  if (!(await mayChangeEmail(tx, actorId, userId)))
    return fail("admin_login", "This is an admin's sign-in email. The Super Admin changes it.");
  const { admin } = supabaseAdmin().auth;
  const accepted = !!login.emailConfirmedAt;
  let { error } = await admin.updateUserById(userId, { email, email_confirm: accepted });
  if (!error && !accepted) {
    // invited and never signed in: the new address gets its own link, and the one sent to the old address stops working
    ({ error } = await admin.inviteUserByEmail(email));
    if (error) await admin.updateUserById(userId, { email: login.email! });
  }
  if (!error) return null;
  return error.code === "email_exists"
    ? fail("email_in_use", "That email already has a login.")
    : fail("login_email", "The sign-in email could not be changed. Try again.");
}
