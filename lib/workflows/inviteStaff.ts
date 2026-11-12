import { supabaseAdmin } from "@/lib/auth/supabase";
import { staffAccess, userProfile } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import type { InviteInput } from "@/lib/validators/auth";

export type InviteResult =
  { ok: true; data: { userId: string } } | { ok: false; error: { code: "invite_failed"; message: string } };

/** Invites by email, then creates user_profile + staff_access in one audited transaction. */
export async function inviteStaff(actorId: string, input: InviteInput): Promise<InviteResult> {
  const { data, error } = await supabaseAdmin().auth.admin.inviteUserByEmail(input.email);
  if (error || !data.user) {
    return { ok: false, error: { code: "invite_failed", message: error?.message ?? "Invite failed" } };
  }
  const userId = data.user.id;
  await withActor(actorId, "invite", async (tx) => {
    await tx.insert(userProfile).values({ userId, fullName: input.fullName, role: input.role });
    if (input.role !== "super_admin" && input.institutionIds.length) {
      await tx.insert(staffAccess).values(input.institutionIds.map((institutionId) => ({ userId, institutionId })));
    }
  });
  return { ok: true, data: { userId } };
}
