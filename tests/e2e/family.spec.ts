import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import { fillForm, landed, PASSWORD, RUN, sendForm, signIn } from "./helpers";

// Stage 4, tasks 2.1 to 2.3 (ADR-059): the invitation with the admission letter, the password, sign in, forgot password,
// and two logins with one email. Against the local stack's Auth and mail catcher.
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:44324";
const RLC = "22222222-2222-4222-8222-222222222222";
const sql = postgres(process.env.DATABASE_URL!);
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
}).auth.admin;
// one person: the parent on the form, and a member of staff with a login of her own
const EMAIL = `both-${RUN}@example.com`;
const STUDENT = `Family Noor ${RUN}`;
const FIRST = "First-pass-12345";
const SECOND = "Second-pass-12345";
const PHONE = { width: 375, height: 812 };
let staffId = "";

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** The address in the newest mail to the parent with this subject; the mail points at the site, the test at its own. */
async function linkIn(subject: string) {
  let id = "";
  await expect
    .poll(
      async () => {
        const res = await fetch(`${MAILPIT}/api/v1/messages?limit=500`);
        const { messages } = (await res.json()) as {
          messages: { ID: string; Subject: string; To: { Address: string }[] }[];
        };
        id = messages.find((m) => m.Subject === subject && m.To.some((t) => t.Address === EMAIL))?.ID ?? "";
        return id;
      },
      { timeout: 30_000 },
    )
    .not.toBe("");
  const { Text } = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Text: string };
  const url = new URL(/https?:\/\/\S+\/family\/choose-password\?token=\S+/.exec(Text)![0]);
  return url.pathname + url.search;
}

const phone = async (browser: Browser, who: string) =>
  (
    await browser.newContext({ viewport: PHONE, extraHTTPHeaders: { "x-forwarded-for": `e2e-family-${RUN}-${who}` } })
  ).newPage();

async function familySignIn(page: Page, password: string) {
  await page.goto("/family/sign-in");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function choose(page: Page, password: string) {
  await page.getByLabel("Password", { exact: false }).first().fill(password);
  await page.getByLabel("Password again").fill(password);
  await page.getByRole("button", { name: "Save and open Raiz" }).click();
}

test.beforeAll(async () => {
  const { data, error } = await admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true });
  if (error) throw error;
  staffId = data.user.id;
  await sql`insert into user_profile (user_id, full_name) values (${staffId}, ${`Family Staff ${RUN}`})`;
  await sql`insert into staff_access (user_id, institution_id, role) values (${staffId}, ${RLC}, 'admission_officer')`;
});

test.afterAll(async () => {
  // this run's logins go; the mail log is insert-only by trigger
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const families = (await tx`select id from family where login_email = ${EMAIL}`).map((r) => r.id as string);
    if (families.length) {
      const users = await tx`select user_id from family_login where family_id in ${tx(families)}`;
      await tx`delete from email_send where family_id in ${tx(families)}`;
      await tx`delete from family_link where family_id in ${tx(families)}`;
      await tx`delete from family_login where family_id in ${tx(families)}`;
      for (const u of users) if (u.user_id) await tx`delete from auth.users where id = ${u.user_id}`;
    }
    await tx`delete from staff_access where user_id = ${staffId}`;
    await tx`delete from user_profile where user_id = ${staffId}`;
    await tx`delete from auth.users where id = ${staffId}`;
  });
  await sql.end();
});

test("invited with the letter, chooses a password, signs in and out, forgets it; staff stays apart", async ({
  browser,
}) => {
  test.setTimeout(240_000);

  // the form, then the office approves it: the mail brings the letter and the invitation
  const applicant = await phone(browser, "form");
  await applicant.goto("/apply");
  await fillForm(applicant, STUDENT, "Raiz Learning Centre");
  await applicant.getByLabel("Email ID").first().fill(EMAIL);
  await sendForm(applicant);
  await expect(applicant.getByTestId("reference")).toBeVisible();

  const office = await (await browser.newContext()).newPage();
  await signIn(office, "officer.lc@raiz.test");
  await office.goto(`/submissions?status=all&q=${encodeURIComponent(STUDENT)}`);
  await office.getByRole("link", { name: STUDENT, exact: true }).click();
  await office.getByRole("link", { name: "Fees", exact: true }).click();
  await office.getByRole("button", { name: "Confirm and continue" }).first().click();
  await expect(office).toHaveURL(/\/fees$/);
  await office.getByRole("button", { name: "Approve" }).click();
  await expect(office.getByTestId("review-status")).toHaveText("Approved");
  const invitation = await linkIn(`${STUDENT} is admitted to Raiz Learning Centre`);

  // the link: the page names the email, tells no other site its address, and takes no short password
  const parent = await phone(browser, "parent");
  const opened = await parent.goto(invitation);
  expect(opened!.ok()).toBe(true);
  await expect(parent.getByRole("heading", { name: "Choose your password" })).toBeVisible();
  await expect(parent.getByText(EMAIL)).toBeVisible();
  await expect(parent.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
  await expect(parent.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  expect(await overflow(parent)).toBeLessThanOrEqual(0);
  const password = parent.locator('input[name="password"]');
  await password.evaluate((el) => el.removeAttribute("minlength")); // past the browser's own check, to the server's
  await choose(parent, "short");
  await expect(parent.getByText("Use at least 12 characters.").last()).toBeVisible();

  await parent.goto(invitation);
  await choose(parent, FIRST);
  await expect(parent).toHaveURL(/\/family$/);
  await expect(parent.getByRole("heading", { name: "Fictional Father" })).toBeVisible();
  await expect(parent.getByText("Your children’s pages open here soon.")).toBeVisible();
  expect(await overflow(parent)).toBeLessThanOrEqual(0);

  // no staff page opens to a family
  for (const path of ["/", "/submissions", "/portals", "/my", "/set-password"]) {
    await parent.goto(path);
    await expect(parent).toHaveURL(/\/login$/);
  }
  for (const path of ["/api/submissions/export?format=csv", "/api/students/export?format=csv"])
    expect((await parent.request.get(path)).status()).toBe(401);
  expect((await parent.request.get(`/api/documents/${crypto.randomUUID()}`)).status()).toBe(401);

  // sign out, sign in, a wrong password, and the link that has been used
  await parent.goto("/family");
  await parent.getByRole("button", { name: "Sign out" }).click();
  await expect(parent).toHaveURL(/\/family\/sign-in$/);
  await parent.goto("/family");
  await expect(parent).toHaveURL(/\/family\/sign-in$/);
  expect(await overflow(parent)).toBeLessThanOrEqual(0);
  await familySignIn(parent, "Wrong-pass-12345");
  await expect(parent.getByText("Email or password is incorrect.")).toBeVisible();
  await familySignIn(parent, PASSWORD); // the staff password of the same email opens no family page
  await expect(parent.getByText("Email or password is incorrect.")).toBeVisible();
  await familySignIn(parent, FIRST);
  await expect(parent).toHaveURL(/\/family$/);
  await parent.goto("/family/sign-in");
  await expect(parent).toHaveURL(/\/family$/);

  // a second device, signed in with the first password
  const other = await phone(browser, "other");
  await familySignIn(other, FIRST);
  await expect(other).toHaveURL(/\/family$/);
  await other.goto(invitation);
  await expect(other.getByText("That link has expired or was already used.")).toBeVisible();
  await other.getByRole("link", { name: "Forgot password" }).click();
  await expect(other).toHaveURL(/\/family\/forgot-password$/);

  // forgot password: the same answer for anybody, the link only for a family
  const answer = "If that email belongs to a family login, a link to choose a new password is on its way.";
  await other.getByLabel("Email").fill(`nobody-${RUN}@example.com`);
  await other.getByRole("button", { name: "Send a link" }).click();
  await expect(other.getByRole("status")).toHaveText(answer);
  await other.goto("/family/forgot-password");
  expect(await overflow(other)).toBeLessThanOrEqual(0);
  await other.getByLabel("Email").fill(EMAIL.toUpperCase());
  await other.getByRole("button", { name: "Send a link" }).click();
  await expect(other.getByRole("status")).toHaveText(answer);
  const reset = await linkIn("Choose a new password for Raiz");
  const third = await phone(browser, "third");
  await third.goto(reset);
  await choose(third, SECOND);
  await expect(third).toHaveURL(/\/family$/);

  // every session from before the new password has ended
  for (const page of [parent, other]) {
    await page.goto("/family");
    await expect(page).toHaveURL(/\/family\/sign-in$/);
  }
  await familySignIn(parent, FIRST);
  await expect(parent.getByText("Email or password is incorrect.")).toBeVisible();
  await familySignIn(parent, SECOND);
  await expect(parent).toHaveURL(/\/family$/);
  const [login] = await sql`select l.last_signed_in_at, l.password_set_at from family_login l
    join family f on f.id = l.family_id where f.login_email = ${EMAIL}`;
  expect(login!.last_signed_in_at).not.toBeNull();
  expect(login!.password_set_at).not.toBeNull();

  // the same email, the staff password, the staff sign-in: a staff member, and nobody to the family's pages
  await parent.goto("/login");
  await parent.getByLabel("Email").fill(EMAIL);
  await parent.getByLabel("Password").fill(PASSWORD);
  await parent.getByRole("button", { name: "Sign in" }).click();
  await expect(landed(parent)).toBeVisible();
  await parent.goto("/family");
  await expect(parent).toHaveURL(/\/family\/sign-in$/);
});
