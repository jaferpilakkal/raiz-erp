import { redirect } from "next/navigation";
import type { AuthUser } from "@/lib/authz";
import { loadAuthUser } from "./profile";
import { supabaseServer } from "./supabase";

export type SessionUser = AuthUser & { fullName: string; email: string | null };

/** Returns the signed-in, active staff member or null. Verifies the token with Supabase (getUser, not getSession). */
export async function getUser(): Promise<SessionUser | null> {
  const { data } = await (await supabaseServer()).auth.getUser();
  if (!data.user) return null;
  const user = await loadAuthUser(data.user.id);
  return user && { ...user, email: data.user.email ?? null };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}
