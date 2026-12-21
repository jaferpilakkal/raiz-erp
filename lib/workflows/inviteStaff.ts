import { supabaseAdmin } from "@/lib/auth/supabase";
import { eq } from "drizzle-orm";
import { db, type Tx } from "@/lib/db/client";
import { hrStarted } from "@/lib/db/hr/start";
import { staffAccess, userProfile } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import type { AuthUser, Grant } from "@/lib/authz";
import type { InviteInput } from "@/lib/validators/auth";
import type { StaffInviteInput } from "@/lib/validators/masters";
import { checkReach, checkResult, distinct, managedBy } from "./staff-rules";

export type InviteResult =
  { ok: true; data: { userId: string } } | { ok: false; error: { code: string; message: string } };

/** `link` ties the new login to its staff record (HR), in the same transaction and before its roles. */
type Link = (tx: Tx, userId: string) => Promise<void>;
type Profile = { fullName: string; superAdmin: boolean; grants: readonly Grant[]; link?: Link };

/** A `link` throws this to undo the invite with a sentence the user may read; any other error stays unsaid. */
export class LinkRefused extends Error {}

const ALREADY = {
  ok: false as const,
  error: {
    code: "already_invited" as const,
    message: "This person already has an account. Change their roles on the Staff screen.",
  },
};

/** Whether a staff profile exists: Auth hands back an invited person who has not accepted yet, as if new. */
async function hasProfile(userId: string) {
  return (
    (await db().select({ id: userProfile.userId }).from(userProfile).where(eq(userProfile.userId, userId))).length > 0
  );
}

/**
 * Saves the new person's profile, or removes the Auth user again so the same invite can be sent once more. Never
 * touches a person who already has a profile: deleting their Auth user would cascade to their profile and roles.
 */
async function saveNew(
  actorId: string | null,
  reason: string,
  userId: string,
  input: Profile,
): Promise<{ ok: true } | { ok: false; error: { code: "already_invited" | "invite_failed"; message: string } }> {
  if (await hasProfile(userId)) return ALREADY;
  try {
    await saveProfile(actorId, reason, userId, input);
    return { ok: true };
  } catch (e) {
    if (await hasProfile(userId)) return ALREADY; // saved by someone else meanwhile
    await supabaseAdmin().auth.admin.deleteUser(userId);
    // a database error carries its query and the person's email: none of it goes to the screen
    const message = e instanceof LinkRefused ? e.message : "The login was not saved. Try again, or ask the Super Admin."; // prettier-ignore
    return { ok: false, error: { code: "invite_failed", message } };
  }
}

/** The profile and the institutions of one staff member, in one audited transaction. */
function saveProfile(actorId: string | null, reason: string, userId: string, input: Profile) {
  return withActor(actorId, reason, async (tx) => {
    // user_profile.role says only "is Super Admin"; every other role is a staff_access row per institution
    await tx
      .insert(userProfile)
      .values({ userId, fullName: input.fullName, role: input.superAdmin ? "super_admin" : null });
    await input.link?.(tx, userId);
    if (!input.superAdmin && input.grants.length) {
      await tx.insert(staffAccess).values(input.grants.map((g) => ({ userId, ...g })));
    }
  });
}

/**
 * Invites by email, then creates user_profile + staff_access in one audited transaction. The rules of giving roles
 * (staff-rules.ts) are checked before the invite is sent, so a refused invite creates no account.
 */
export async function inviteStaff(
  actor: AuthUser,
  input: StaffInviteInput,
  link?: Link,
  /** For the teachers list, which has its own right: the Teacher role there and nothing else, whatever `input` says. */
  teacherAt?: string,
): Promise<InviteResult> {
  const grants = teacherAt ? [{ institutionId: teacherAt, role: "teacher" as const }] : distinct(input.grants);
  const superAdmin = !teacherAt && input.superAdmin;
  const want = { superAdmin, grants: superAdmin ? [] : grants };
  // from a staff record also without a role: the login then opens only My page (B4)
  const reach = checkReach(actor, teacherAt ? [teacherAt] : await managedBy(actor), want);
  const refused = reach ?? (await checkResult(want, db(), !!link));
  if (refused && !refused.ok) return { ok: false, error: refused.error };
  if (!link && (await hrStarted()))
    return {
      ok: false,
      error: {
        code: "from_record",
        message: "A new login starts from a staff record now: add the person in HR, then give the role there.",
      },
    };
  const { data, error } = await supabaseAdmin().auth.admin.inviteUserByEmail(input.email);
  if (error?.code === "email_exists") return ALREADY;
  if (error || !data.user) {
    return { ok: false, error: { code: "invite_failed", message: error?.message ?? "Invite failed" } };
  }
  const userId = data.user.id;
  const saved = await saveNew(actor.id, "invite", userId, { fullName: input.fullName, ...want, link });
  return saved.ok ? { ok: true, data: { userId } } : saved;
}

export type StaffLinkResult =
  | { ok: true; data: { userId: string; tokenHash: string } }
  | { ok: false; error: { code: "invite_failed" | "already_invited"; message: string } };

/**
 * The same as an invite, with no email and no signed-in actor: for the first accounts, before any super admin exists
 * to invite and before the mail server does (go-live B10, scripts/ops/create-staff.ts). The invite token comes back
 * to the caller, who hands over the link. If the profile cannot be saved, the new Auth user is removed again so the
 * same command can run once more.
 */
export async function createStaffWithLink(input: InviteInput): Promise<StaffLinkResult> {
  const admin = supabaseAdmin();
  const { data, error } = await admin.auth.admin.generateLink({ type: "invite", email: input.email });
  if (error || !data.user || !data.properties) {
    return { ok: false, error: { code: "invite_failed", message: error?.message ?? "No invite link was returned" } };
  }
  const userId = data.user.id;
  const saved = await saveNew(null, "bootstrap", userId, {
    fullName: input.fullName,
    superAdmin: input.role === "super_admin",
    grants: input.institutionIds.map((institutionId) => ({ institutionId, role: input.role })),
  });
  return saved.ok ? { ok: true, data: { userId, tokenHash: data.properties.hashed_token } } : saved;
}
