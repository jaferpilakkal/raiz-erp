import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { confirmFromList, fillForm, RUN, signIn, signOut, submitForm } from "./helpers";

// M10 task 9: the super admin makes an accountant for Raiz Learning Centre, who lands on Fee collection › Students
// and reaches nothing of the admission portal. The invite token comes from the admin API's generateLink, as in
// passwords.spec. Fictional users only.
test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const PASS = "Accountant-pass-67890";
let rlcApplication = "";
let rzgApplication = "";
let letterUrl = "";

/** The sidebar's links; below 1024 px they sit behind the Menu button. */
const mainNav = async (page: Page) => {
  const menu = page.getByRole("button", { name: "Menu" });
  if (await menu.isVisible()) await menu.click();
  return page.getByRole("navigation", { name: "Main" });
};

test.beforeAll(async ({ browser }) => {
  // an approved Raiz Learning Centre form with its letter, and a Raiz Global form
  const name = await submitForm(browser, "Accountant", "RLC");
  const page = await browser.newPage();
  await signIn(page, "officer.lc@raiz.test");
  const fees = await confirmFromList(page, name);
  rlcApplication = /\/applications\/([0-9a-f-]+)\//.exec(fees)![1];
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  await page.getByRole("link", { name: "Letter", exact: true }).click();
  letterUrl = (await page.getByRole("link", { name: "Download PDF", exact: true }).getAttribute("href"))!;
  await page.close();

  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `e2e-accountant-${RUN}` } });
  const parent = await ctx.newPage();
  const rzgName = `E2E ${RUN} Accountant RZG`;
  await parent.goto("/apply");
  await fillForm(parent, rzgName, "Raiz Global");
  await parent.getByRole("button", { name: "Submit admission form" }).click();
  await expect(parent.getByTestId("reference")).toBeVisible();
  await ctx.close();
  const sql = postgres(process.env.DATABASE_URL!);
  [{ id: rzgApplication }] = await sql<{ id: string }[]>`select id from application where student_name = ${rzgName}`;
  await sql.end();
});

for (const [size, viewport] of [
  ["desktop", { width: 1440, height: 900 }],
  ["375 px", { width: 375, height: 812 }],
] as const) {
  test(`the super admin makes an accountant, who reaches only fee collection (${size})`, async ({
    page: adminPage,
    browser,
  }) => {
    const email = `accountant-${RUN}-${viewport.width}@example.com`;
    let page = adminPage;
    await signIn(page, "admin@raiz.test");
    await page.goto("/masters/staff");
    const invite = page.locator("section", { has: page.getByRole("heading", { name: "Invite staff" }) });
    await invite.getByLabel("Email").fill(email);
    await invite.getByLabel("Full name").fill(`Example Accountant ${viewport.width}`);
    // no role is chosen for you (Q20 A); Super Admin works in every institution: no boxes, "All institutions"
    const boxes = invite.getByRole("group", { name: "Institutions" });
    await expect(invite.getByLabel("Role")).toHaveValue("");
    await invite.getByLabel("Role").selectOption({ label: "Super Admin" });
    await expect(boxes.getByText("All institutions")).toBeVisible();
    await expect(invite.getByLabel("Raiz Learning Centre")).toBeHidden();
    await invite.getByLabel("Role").selectOption({ label: "Accountant" });
    await expect(boxes.getByText("All institutions")).toBeHidden();
    await invite.getByLabel("Raiz Learning Centre").check();
    // back to Super Admin and on again: the box keeps its tick, so what is posted is what was chosen
    await invite.getByLabel("Role").selectOption({ label: "Super Admin" });
    await expect(invite.getByLabel("Raiz Learning Centre")).toBeHidden();
    await invite.getByLabel("Role").selectOption({ label: "Accountant" });
    await expect(invite.getByLabel("Raiz Learning Centre")).toBeChecked();
    await invite.getByRole("button", { name: "Send invite" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Done." })).toBeVisible(); // the toast
    // the sent form resets to "Choose…", and the boxes follow it
    await expect(invite.getByLabel("Role")).toHaveValue("");
    await expect(boxes.getByText("All institutions")).toBeHidden();
    await expect(invite.getByLabel("Raiz Learning Centre")).not.toBeChecked();
    await signOut(page);
    const ctx = await browser.newContext({ viewport }); // the accountant at this size
    page = await ctx.newPage();

    const { data, error } = await admin.auth.admin.generateLink({ type: "invite", email });
    expect(error).toBeNull();
    const userId = data.user!.id;
    try {
      await page.goto(`/auth/confirm?token_hash=${data.properties!.hashed_token}&type=invite`);
      await page.getByLabel("New password").fill(PASS);
      await page.getByLabel("Confirm password").fill(PASS);
      await page.click('button:has-text("Set password")');

      // the start page: Fee accounts, and a sidebar with nothing else
      await expect(page).toHaveURL(/\/fee-collection$/);
      await expect(page.getByRole("heading", { name: "Fee accounts", level: 1 })).toBeVisible();
      await expect(page.getByTestId("fee-students")).toBeVisible(); // the approved form above is in the list
      const nav = await mainNav(page);
      await expect(nav).toContainText("Finance");
      await expect(nav.getByRole("link")).toHaveText(["Fee accounts", "Payments"]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
        0,
      );

      for (const path of [
        "/submissions",
        "/submissions/new",
        "/students",
        "/divisions",
        "/allocate",
        "/masters",
        `/applications/${rlcApplication}`,
        `/applications/${rzgApplication}`,
      ])
        expect((await page.goto(path))?.status(), path).toBe(404);
      expect((await page.request.get(letterUrl)).status()).toBe(404);
      expect((await page.request.get("/api/submissions/export")).status()).toBe(403);
      expect((await page.request.get("/api/students/export")).status()).toBe(403);
      await page.goto("/dashboard");
      await expect(page).toHaveURL(/\/fee-collection$/);
    } finally {
      const sql = postgres(process.env.DATABASE_URL!);
      await sql`delete from staff_access where user_id = ${userId}`;
      await sql`delete from user_profile where user_id = ${userId}`;
      await sql.end();
      await admin.auth.admin.deleteUser(userId);
      await ctx.close();
    }
  });
}

test("an officer sees Fee collection › Students beside the admission links; a coordinator does not", async ({
  page,
}) => {
  await signIn(page, "officer.lc@raiz.test");
  let nav = await mainNav(page);
  await expect(nav.getByRole("link", { name: "Submissions" })).toBeVisible();
  await expect(nav.locator('a[href="/fee-collection"]')).toHaveText("Fee accounts");
  await expect(nav).toContainText("Finance");
  await signOut(page);

  await signIn(page, "coordinator@raiz.test");
  nav = await mainNav(page);
  await expect(nav.locator('a[href="/fee-collection"]')).toHaveCount(0);
  await expect(nav).not.toContainText("Fee collection");
  expect((await page.goto("/fee-collection"))?.status()).toBe(404);
});
