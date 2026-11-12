import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/lib/db/client";
import { staffAccess, userProfile } from "@/lib/db/schema";
import type { AuthUser } from "@/lib/authz";
import { supabaseServer } from "./supabase";

export type SessionUser = AuthUser & { fullName: string; email: string | null };

/** Returns the signed-in, active staff member or null. Verifies the token with Supabase (getUser, not getSession). */
export async function getUser(): Promise<SessionUser | null> {
  const { data } = await (await supabaseServer()).auth.getUser();
  if (!data.user) return null;
  const [profile] = await db().select().from(userProfile).where(eq(userProfile.userId, data.user.id));
  if (!profile || !profile.isActive) return null;
  const rows = await db()
    .select({ id: staffAccess.institutionId })
    .from(staffAccess)
    .where(eq(staffAccess.userId, profile.userId));
  return {
    id: profile.userId,
    role: profile.role,
    isActive: profile.isActive,
    institutionIds: rows.map((r) => r.id),
    fullName: profile.fullName,
    email: data.user.email ?? null,
  };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}
