"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/auth/supabase";
import { authorize } from "@/lib/authz";
import { inviteInput, loginInput } from "@/lib/validators/auth";
import { inviteStaff } from "@/lib/workflows/inviteStaff";

export type ActionResult =
  | { ok: true; message?: string }
  | { ok: false; error: { code: string; message: string; fields?: Record<string, string>; suggestion?: string } };

export async function loginAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const parsed = loginInput.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: "Enter your email and password." } };
  const { error } = await (await supabaseServer()).auth.signInWithPassword(parsed.data);
  if (error) return { ok: false, error: { code: "credentials", message: "Email or password is incorrect." } };
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  await (await supabaseServer()).auth.signOut();
  redirect("/login");
}

export async function inviteStaffAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const parsed = inviteInput.safeParse({
    email: form.get("email"),
    fullName: form.get("fullName"),
    role: form.get("role"),
    institutionIds: form.getAll("institutionIds"),
  });
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: "Check the invite details." } };
  const user = await requireUser();
  const auth = authorize(user, "staffAccess.manage");
  if (!auth.ok) return { ok: false, error: { code: auth.error.code, message: "You cannot invite staff." } };
  const r = await inviteStaff(user.id, parsed.data);
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}
