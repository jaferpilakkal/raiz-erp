import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { confirmFromList, fillForm, openPortal, RUN, sendForm, signIn, signOut, submitForm } from "./helpers";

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
let rlcEnrolment = "";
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
  await sendForm(parent);
  await expect(parent.getByTestId("reference")).toBeVisible();
  await ctx.close();
  const sql = postgres(process.env.DATABASE_URL!);
  [{ id: rzgApplication }] = await sql<{ id: string }[]>`select id from application where student_name = ${rzgName}`;
  [{ id: rlcEnrolment }] = await sql<
    { id: string }[]
  >`select id from enrolment where application_id = ${rlcApplication}`;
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
    // no role is ticked for you (Q20 A); Super Admin works in every institution: no lines, "All institutions"
    const super_ = invite.getByLabel("Super Admin");
    const line = invite.getByRole("group", { name: "Raiz Learning Centre" });
    await expect(super_).not.toBeChecked();
    await expect(line.getByLabel("Accountant")).not.toBeChecked();
    await super_.check();
    await expect(invite.getByText("All institutions")).toBeVisible();
    await expect(line).toBeHidden();
    await super_.uncheck();
    await expect(invite.getByText("All institutions")).toBeHidden();
    await line.getByLabel("Accountant").check();
    // Super Admin on and off again: the tick keeps, so what is posted is what was chosen
    await super_.check();
    await expect(line).toBeHidden();
    await super_.uncheck();
    await expect(line.getByLabel("Accountant")).toBeChecked();
    await invite.getByRole("button", { name: "Send invite" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Done." })).toBeVisible(); // the toast
    // the sent form resets, and the ticks follow
    await expect(super_).not.toBeChecked();
    await expect(line.getByLabel("Accountant")).not.toBeChecked();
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

      // the start page: the portal menu, with the accountant's two portals and My page (ADR-052, N2)
      await expect(page).toHaveURL(/\/portals$/);
      await expect(page.getByTestId("portal-tile")).toHaveText([/^Fee collection/, /^Accounts/, /^My page/]);
      // Fee collection opens on its dashboard, with the fee parts only (PR 6), and a sidebar with nothing else
      await openPortal(page, "Fee collection");
      await expect(page).toHaveURL(/\/dashboard\/fees$/);
      await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
      await expect(page.getByTestId("fee-figures")).toBeVisible();
      await expect(page.getByTestId("chart-fees")).toBeVisible();
      for (const id of ["kpi-approved", "kpi-enrolled", "awaiting", "chart-admissions", "chart-grades"])
        await expect(page.getByTestId(id), id).toHaveCount(0);
      let nav = await mainNav(page);
      await expect(nav.locator("p")).toHaveText(["Fee collection", "Me"]);
      await expect(nav.getByRole("link")).toHaveText([
        "All portals",
        "Dashboard",
        "Fee accounts",
        "Payments",
        /^Refund requests/,
        "My page",
      ]);
      // Accounts: its ten links, and the finalized salary sheet under "From HR", since the accountant has no HR tile
      await page.goto("/accounts");
      nav = await mainNav(page);
      await expect(nav.locator("p")).toHaveText(["Accounts", "From HR", "Me"]);
      await expect(nav.getByRole("link")).toHaveText([
        "All portals",
        "Dashboard",
        "Add",
        "Entries",
        "Day close",
        "Money on its way",
        "Owed & advances",
        "Money accounts",
        "Bank match & month close",
        "Reports",
        "Setup & categories",
        "Salaries",
        "My page",
      ]);
      await expect(nav.getByRole("link", { name: "Salaries" })).toHaveAttribute("href", "/hr/salaries");
      await page.goto("/fee-collection");
      await expect(page.getByRole("heading", { name: "Fee accounts", level: 1 })).toBeVisible();
      await expect(page.getByTestId("fee-students")).toBeVisible(); // the approved form above is in the list
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
        0,
      );

      for (const path of [
        "/submissions",
        "/submissions/new",
        "/students",
        "/divisions",
        "/re-registration/grades",
        "/allocate",
        "/masters",
        `/applications/${rlcApplication}`,
        `/applications/${rzgApplication}`,
      ])
        expect((await page.goto(path))?.status(), path).toBe(404);
      expect((await page.request.get(letterUrl)).status()).toBe(404);
      expect((await page.request.get("/api/submissions/export")).status()).toBe(403);
      expect((await page.request.get("/api/students/export")).status()).toBe(403);
      // the old Dashboard address leads to where the login lands; Admission's and Academics' dashboards are not theirs
      expect((await page.goto("/dashboard"))?.status()).toBe(200);
      await expect(page).toHaveURL(/\/portals$/);
      for (const path of ["/dashboard/admission", "/dashboard/academics"]) {
        await page.goto(path);
        await expect(page, path).toHaveURL(/\/portals$/);
      }

      // roles change (7 Dec 2026): the accountant reads a fee account (no lock switch, no Collect fee; nothing is overpaid),
      // cannot open the collect page, and opens the payments log
      expect((await page.goto(`/fee-collection/${rlcEnrolment}`))?.status()).toBe(200);
      await expect(page.getByRole("switch")).toHaveCount(0);
      for (const id of ["collect-fee", "carry-1", "carry-2", "refund-1", "refund-2", "cancel-receipt"])
        await expect(page.getByTestId(id), id).toHaveCount(0);
      expect((await page.goto(`/fee-collection/${rlcEnrolment}/collect`))?.status()).toBe(404);
      expect((await page.goto("/fee-collection/refund-requests"))?.status()).toBe(200); // the owner, 8 Dec 2026
      await expect(page.getByRole("heading", { name: "Refund requests", level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
        0,
      );
      expect((await page.goto("/fee-collection/payments"))?.status()).toBe(200);
      await expect(page.getByTestId("payments-log")).toBeVisible();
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
  await expect(page.getByTestId("portal-tile")).toHaveText([/^Admission/, /^Fee collection/, /^My page/]);
  await openPortal(page, "Admission");
  let nav = await mainNav(page);
  await expect(nav.getByRole("link", { name: "Submissions" })).toBeVisible();
  await openPortal(page, "Fee collection");
  nav = await mainNav(page);
  await expect(nav.locator('a[href="/fee-collection"]')).toHaveText("Fee accounts");
  await expect(nav.getByRole("link", { name: /^Refund requests/ })).toHaveCount(0); // an officer asks, an accountant decides
  await signOut(page);

  await signIn(page, "coordinator@raiz.test");
  nav = await mainNav(page);
  await expect(nav.locator('a[href="/fee-collection"]')).toHaveCount(0);
  await expect(nav).not.toContainText("Fee collection");
  expect((await page.goto("/fee-collection"))?.status()).toBe(404);
});
