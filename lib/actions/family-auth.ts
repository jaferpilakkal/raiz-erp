"use server";

// The family's login (ADR-059). No session exists before these, so instead of authorize(): zod, then a rate limit.
import { randomUUID } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { clientIp } from "@/lib/auth/client-ip";
import { signInAddress } from "@/lib/auth/family";
import { supabaseServer } from "@/lib/auth/supabase";
import { familyYears } from "@/lib/db/family/children";
import { rateLimit } from "@/lib/db/rate-limit";
import { emailOn } from "@/lib/email/mailer";
import { CLOSED_LOGIN } from "@/lib/families/labels";
import { choosePasswordInput, familyForgotPasswordInput, familySignInInput } from "@/lib/validators/family";
import { sendEmail } from "@/lib/workflows/email";
import { askNewPassword, choosePassword, familyOfEmail, recordSignIn } from "@/lib/workflows/family/login";
import type { ActionResult } from "./auth";

// per connection as wide as the parent form's (form-limit.ts): many families share one mobile network or the school Wi-Fi
const PER_CONNECTION = 50;

/** A refused sign-in never answers sooner: Supabase is quicker for an address it does not know than for a wrong password. */
const REFUSAL_MS = 600;

const refuse = (code: string, message: string): ActionResult => ({ ok: false, error: { code, message } });
const tooMany = () => refuse("rate_limited", "Too many tries. Try again in a few minutes.");
const wrong = () => refuse("credentials", "Email or password is incorrect.");

/** Once the last child has gone the login is closed (gap 5): said in words, instead of a sign-in that goes nowhere. */
async function open(familyId: string, userId: string): Promise<ActionResult | null> {
  if (!(await familyYears(familyId)).length) {
    await (await supabaseServer()).auth.signOut({ scope: "local" });
    return refuse("closed", CLOSED_LOGIN);
  }
  await recordSignIn(userId);
  return null;
}

export async function familySignInAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const parsed = familySignInInput.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return refuse("invalid", "Enter your email and password.");
  const { email, password } = parsed.data;
  if (
    !(await rateLimit("family-sign-in-address", await clientIp(), PER_CONNECTION, 600)) ||
    !(await rateLimit("family-sign-in-email", email, 10, 600))
  )
    return tooMany();
  const refusal = new Promise((r) => setTimeout(r, REFUSAL_MS));
  const found = await familyOfEmail(email);
  const supabase = await supabaseServer();
  // one that never chose a password, or whose login began again, has no sign-in of its own
  const { data, error } = await supabase.auth.signInWithPassword({
    email: signInAddress(found?.userId ? found.familyId : randomUUID()),
    password,
  });
  if (error) {
    await refusal;
    return error.status === 429 ? tooMany() : wrong();
  }
  // only a family's own sign-in exists under that address
  const closed = await open(found!.familyId, data.user.id);
  if (closed) return closed;
  // "Pay now" in the reminder of the 28th opens Fees; no other address is ever taken from the form
  redirect(form.get("to") === "fees" ? "/family/fees" : "/family");
}

export async function familySignOutAction(): Promise<void> {
  // this device only: father and mother share the one login
  await (await supabaseServer()).auth.signOut({ scope: "local" });
  redirect("/family/sign-in");
}

export async function choosePasswordAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const parsed = choosePasswordInput.safeParse({
    token: form.get("token"),
    password: form.get("password"),
    confirm: form.get("confirm"),
  });
  if (!parsed.success) return refuse("invalid", parsed.error.issues[0].message);
  if (!(await rateLimit("family-password", await clientIp(), PER_CONNECTION, 600))) return tooMany();
  const { token, password } = parsed.data;
  const chosen = await choosePassword(token, password);
  if (!chosen.ok)
    return refuse(
      "rejected",
      chosen.code === "expired"
        ? "That link has expired or was already used."
        : chosen.code === "same_password"
          ? "Choose a password different from the old one."
          : chosen.code === "weak_password"
            ? "That password is too easy to guess. Choose another."
            : "The password could not be set. Try again in a few minutes.",
    );
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: signInAddress(chosen.familyId),
    password,
  });
  if (error) redirect("/family/sign-in"); // the password is set; signing in can be tried there
  // this page renders again with its link used, which would lose the sentence: the sign-in page says it
  if (await open(chosen.familyId, data.user.id)) redirect("/family/sign-in?closed");
  redirect("/family");
}

/** The answer is the same for every email, and the link is made and mailed after it: neither text nor time tells. */
export async function familyForgotPasswordAction(
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const parsed = familyForgotPasswordInput.safeParse({ email: form.get("email") });
  if (!parsed.success) return refuse("invalid", "Enter your email.");
  const { email } = parsed.data;
  if (
    !(await rateLimit("family-forgot-address", await clientIp(), PER_CONNECTION, 3600)) ||
    !(await rateLimit("family-forgot-email", email, 5, 3600))
  )
    return tooMany();
  if (emailOn())
    after(async () => {
      try {
        const job = await askNewPassword(email);
        if (job) await sendEmail(job, null);
      } catch (e) {
        Sentry.captureException(e);
      }
    });
  return {
    ok: true,
    message: "If that email belongs to a family login, a link to choose a new password is on its way.",
  };
}
