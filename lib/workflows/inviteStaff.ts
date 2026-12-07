import { supabaseAdmin } from "@/lib/auth/supabase";
import { staffAccess, userProfile } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import type { InviteInput } from "@/lib/validators/auth";

export type InviteResult =
  { ok: true; data: { userId: string } } | { ok: false; error: { code: "invite_failed"; message: string } };

/** The profile and the institutions of one staff member, in one audited transaction. */
function saveProfile(actorId: string | null, reason: string, userId: string, input: InviteInput) {
  return withActor(actorId, reason, async (tx) => {
    // user_profile.role says only "is Super Admin"; every other role is a staff_access row per institution
    await tx
      .insert(userProfile)
      .values({ userId, fullName: input.fullName, role: input.role === "super_admin" ? "super_admin" : null });
    if (input.role !== "super_admin" && input.institutionIds.length) {
      await tx
        .insert(staffAccess)
        .values(input.institutionIds.map((institutionId) => ({ userId, institutionId, role: input.role })));
    }
  });
}

/** Invites by email, then creates user_profile + staff_access in one audited transaction. */
export async function inviteStaff(actorId: string, input: InviteInput): Promise<InviteResult> {
  const { data, error } = await supabaseAdmin().auth.admin.inviteUserByEmail(input.email);
  if (error || !data.user) {
    return { ok: false, error: { code: "invite_failed", message: error?.message ?? "Invite failed" } };
  }
  const userId = data.user.id;
  await saveProfile(actorId, "invite", userId, input);
  return { ok: true, data: { userId } };
}

export type StaffLinkResult =
  | { ok: true; data: { userId: string; tokenHash: string } }
  | { ok: false; error: { code: "invite_failed"; message: string } };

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
  try {
    await saveProfile(null, "bootstrap", userId, input);
  } catch (e) {
    await admin.auth.admin.deleteUser(userId);
    const why = e instanceof Error ? e.message : String(e);
    return { ok: false, error: { code: "invite_failed", message: `The profile was not saved (${why}).` } };
  }
  return { ok: true, data: { userId, tokenHash: data.properties.hashed_token } };
}
