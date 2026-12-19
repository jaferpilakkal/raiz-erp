import { redirect } from "next/navigation";
import { cache } from "react";
import type { AuthUser } from "@/lib/authz";
import { loadAuthUser } from "./profile";
import { supabaseServer } from "./supabase";

/** `employmentId` is their own latest employment: what My page and the bell show (M18). */
export type SessionUser = AuthUser & { fullName: string; email: string | null; employmentId: string | null };

/**
 * Returns the signed-in, active staff member or null. Verifies the token with Supabase (getUser, not getSession).
 * Once per request: the staff layout and its page both ask, and each ask is a call to Supabase Auth.
 */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  const { data } = await (await supabaseServer()).auth.getUser();
  if (!data.user) return null;
  const user = await loadAuthUser(data.user.id);
  return user && { ...user, email: data.user.email ?? null };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}
