"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { loadAuthUser } from "@/lib/auth/profile";
import { supabaseServer } from "@/lib/auth/supabase";
import { authorize, may } from "@/lib/authz";
import { forgotPasswordInput, loginInput, setPasswordInput } from "@/lib/validators/auth";
import { MENU_PAGE } from "@/lib/portals";
import { formToObject, staffInviteInput } from "@/lib/validators/masters";
import { inviteStaff } from "@/lib/workflows/inviteStaff";

export type ActionResult =
  | { ok: true; message?: string }
  | { ok: false; error: { code: string; message: string; fields?: Record<string, string>; suggestion?: string } };

export async function loginAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const parsed = loginInput.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: "Enter your email and password." } };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { ok: false, error: { code: "credentials", message: "Email or password is incorrect." } };
  // a sign-in account without an active staff profile would only bounce back here from the menu page, with no reason
  if (!(await loadAuthUser(data.user.id))) {
    await supabase.auth.signOut();
    return {
      ok: false,
      error: { code: "no_access", message: "This account has no access to Raiz ERP yet. Ask your super admin." },
    };
  }
  redirect(MENU_PAGE); // it sends a login with one portal, or none, onwards
}

export async function logoutAction(): Promise<void> {
  await (await supabaseServer()).auth.signOut();
  redirect("/login");
}

export async function inviteStaffAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const parsed = staffInviteInput.safeParse(formToObject(form));
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: "Check the invite details." } };
  const user = await requireUser();
  // each institution the invite gives a role in, or at least one the user manages (the workflow checks the rest)
  const scopes = parsed.data.grants.length ? parsed.data.grants.map((g) => g.institutionId) : [undefined];
  if (
    !may(user, "staff.manage") ||
    scopes.some((id) => id && !authorize(user, "staff.manage", { institutionId: id }).ok)
  )
    return { ok: false, error: { code: "forbidden", message: "You cannot invite staff." } };
  const r = await inviteStaff(user, parsed.data);
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

/** Where an invite or reset link lands (/set-password): the link's session sets the staff member's own password. */
export async function setPasswordAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const parsed = setPasswordInput.safeParse({ password: form.get("password"), confirm: form.get("confirm") });
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: parsed.error.issues[0].message } };
  await requireUser(); // only an active staff member with a valid session
  const { error } = await (await supabaseServer()).auth.updateUser({ password: parsed.data.password });
  if (error) {
    const message =
      error.code === "same_password"
        ? "Choose a password different from the old one."
        : error.code === "weak_password"
          ? "That password is too easy to guess. Choose another."
          : "The password could not be set. Ask for a new link.";
    return { ok: false, error: { code: "rejected", message } };
  }
  redirect(MENU_PAGE); // it sends a login with one portal, or none, onwards
}

/** Sends a reset link. The answer never says whether the email has an account. */
export async function forgotPasswordAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const parsed = forgotPasswordInput.safeParse({ email: form.get("email") });
  if (!parsed.success) return { ok: false, error: { code: "invalid", message: "Enter your email." } };
  const { error } = await (await supabaseServer()).auth.resetPasswordForEmail(parsed.data.email);
  if (error?.status === 429)
    return { ok: false, error: { code: "rate_limited", message: "Too many requests. Try again in a few minutes." } };
  // the answer stays the same; the log (and Sentry) show a broken mail setup. No email address in the log.
  if (error) console.error("password reset email failed:", error.code ?? error.status);
  return { ok: true, message: "If that email belongs to a staff account, a link to set a new password is on its way." };
}
