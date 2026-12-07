import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { PASSWORD, RUN } from "./helpers";

// Invite and reset links (M9b): the token comes from the admin API's generateLink, the same token the email carries,
// so no mail server is needed. Fictional users only.
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const NEW_PASSWORD = "Another-pass-67890";

async function signInWith(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button:has-text("Sign in")');
}

async function setPassword(page: import("@playwright/test").Page, password: string, confirm = password) {
  await expect(page.getByRole("heading", { name: "Set your password" })).toBeVisible();
  await page.getByLabel("New password").fill(password);
  await page.getByLabel("Confirm password").fill(confirm);
  await page.click('button:has-text("Set password")');
}

test("forgot password: a reset link lets an officer choose a new password, and the old one stops working", async ({
  page,
}) => {
  const email = "officer.both@raiz.test";
  await page.goto("/login");
  await page.click("text=Forgot password?");
  await expect(page.getByRole("heading", { name: "Forgot password" })).toBeVisible();
  await page.fill('input[name="email"]', email);
  await page.click('button:has-text("Send a link")');
  await expect(page.getByRole("status")).toContainText("If that email belongs to a staff account");

  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
  expect(error).toBeNull();
  try {
    await page.goto(`/auth/confirm?token_hash=${data.properties!.hashed_token}&type=recovery`);
    await setPassword(page, "short-pass");
    await expect(page.getByText("at least 12")).toBeVisible();
    await setPassword(page, NEW_PASSWORD, `${NEW_PASSWORD}x`);
    await expect(page.getByText("do not match")).toBeVisible();
    await setPassword(page, NEW_PASSWORD);
    await expect(page.getByTestId("dashboard-shell")).toBeVisible();
    await page.getByTestId("account-menu").click();
    await page.click('button:has-text("Sign out")');

    await signInWith(page, email, PASSWORD);
    await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
    await signInWith(page, email, NEW_PASSWORD);
    await expect(page.getByTestId("dashboard-shell")).toBeVisible();
    await page.getByTestId("account-menu").click();
    await page.click('button:has-text("Sign out")');

    // the link worked once
    await page.goto(`/auth/confirm?token_hash=${data.properties!.hashed_token}&type=recovery`);
    await expect(page.getByText("expired or was already used")).toBeVisible();
  } finally {
    // back to the seed password for the other specs, whatever happened above
    const { error: e } = await admin.auth.admin.updateUserById(data.user!.id, { password: PASSWORD });
    expect(e).toBeNull();
  }
});

test("an invited staff member sets a password from the invite link and signs in", async ({ page }) => {
  const email = `invited-${RUN}@example.com`;
  const { data, error } = await admin.auth.admin.generateLink({ type: "invite", email });
  expect(error).toBeNull();
  const sql = postgres(process.env.DATABASE_URL!);
  try {
    // what inviteStaff does after the invite (screen 10)
    await sql`insert into user_profile (user_id, full_name, role) values (${data.user!.id}, 'Invited Officer', 'admission_officer')`;
    await sql`insert into staff_access (user_id, institution_id, role) values (${data.user!.id}, '22222222-2222-4222-8222-222222222222', 'admission_officer')`;

    await page.goto(`/auth/confirm?token_hash=${data.properties!.hashed_token}&type=invite`);
    await expect(page.getByText(email)).toBeVisible();
    await setPassword(page, NEW_PASSWORD);
    await expect(page.getByTestId("dashboard-shell")).toHaveAttribute("data-role", "admission_officer");
    await page.getByTestId("account-menu").click();
    await page.click('button:has-text("Sign out")');
    await signInWith(page, email, NEW_PASSWORD);
    await expect(page.getByTestId("dashboard-shell")).toBeVisible();
  } finally {
    await sql`delete from staff_access where user_id = ${data.user!.id}`;
    await sql`delete from user_profile where user_id = ${data.user!.id}`;
    await sql.end();
    await admin.auth.admin.deleteUser(data.user!.id);
  }
});

test("a malformed link and an unknown token go to Forgot password; set-password needs a session", async ({ page }) => {
  await page.goto("/auth/confirm?type=signup&token_hash=x");
  await expect(page.getByText("expired or was already used")).toBeVisible();
  await page.goto("/auth/confirm?type=recovery&token_hash=not-a-real-token");
  await expect(page.getByText("expired or was already used")).toBeVisible();
  await page.goto("/set-password");
  await expect(page).toHaveURL(/\/login/);
});

test("an account with no staff profile is told so, and is not left signed in", async ({ page }) => {
  // made on Supabase's Authentication page only, as the owner first did on production: no role, no institutions
  const email = `noprofile-${RUN}@raiz.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  expect(error).toBeNull();
  try {
    await signInWith(page, email, PASSWORD);
    await expect(page.getByRole("alert").filter({ hasText: "no access to Raiz ERP yet" })).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/); // signed out again, so no session is left behind
  } finally {
    await admin.auth.admin.deleteUser(data.user!.id);
  }
});
