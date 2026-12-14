import { expect, test } from "@playwright/test";

// Fictional local seed users (supabase/seed.sql). Run after `pnpm db:reset` with .env.local pointing at the local stack.
const PASSWORD = "Test-pass-12345";
const users = [
  { email: "admin@raiz.test", role: "super_admin" },
  { email: "officer@raiz.test", role: "admission_officer" },
  { email: "coordinator@raiz.test", role: "academic_coordinator" },
];

for (const u of users) {
  test(`${u.role} signs in to the shell and signs out`, async ({ page }) => {
    await page.goto("/login");
    await page.fill('input[name="email"]', u.email);
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button:has-text("Sign in")');
    await expect(page.getByTestId("dashboard-shell")).toHaveAttribute("data-role", u.role);
    await page.getByTestId("account-menu").click();
    await page.click('button:has-text("Sign out")');
    await expect(page).toHaveURL(/\/login/);
  });
}

test("the account menu folds on Escape and when Tab leaves it", async ({ page }) => {
  await page.goto("/login");
  await page.fill('input[name="email"]', "officer@raiz.test");
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(page.getByTestId("dashboard-shell")).toBeVisible();
  const account = page.getByTestId("account-menu");
  const signOut = page.getByRole("button", { name: "Sign out" });

  await account.click();
  await expect(account).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(account).toHaveAttribute("aria-expanded", "false");
  await expect(account).toBeFocused(); // focus returns to the button

  await page.keyboard.press("Enter");
  await expect(account).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(signOut).toBeFocused(); // Sign out comes right after its button
  await page.keyboard.press("Tab");
  await expect(account).toHaveAttribute("aria-expanded", "false"); // focus left the menu
  await expect(signOut).toBeHidden();
});

// the sidebar per role: the exact links, their groups and where each goes (Q15 A, docs/plans/ui-redesign.md §3.14)
const sidebars = [
  {
    email: "admin@raiz.test",
    headings: ["Admissions", "Academics", "Finance", "Accounts", "HR", "Settings"],
    links: [
      ["Dashboard", "/dashboard"],
      ["Submissions", "/submissions"],
      ["Allocation", "/allocate"],
      ["Divisions", "/divisions"],
      ["Students", "/students"],
      ["Fee accounts", "/fee-collection"],
      ["Payments", "/fee-collection/payments"],
      ["Refund requests", "/fee-collection/refund-requests"], // for whoever may refund (the owner, 8 Dec 2026)
      ["Accounts dashboard", "/accounts"],
      ["Add", "/accounts/add"],
      ["Entries", "/accounts/entries"],
      ["Day close", "/accounts/day-close"],
      ["Money on its way", "/accounts/on-its-way"],
      ["Owed & advances", "/accounts/owed"],
      ["Money accounts", "/accounts/money"],
      ["Bank match & month close", "/accounts/month-close"],
      ["Reports", "/accounts/reports"],
      ["Setup & categories", "/accounts/setup"],
      ["HR dashboard", "/hr"],
      ["Staff", "/hr/staff"],
      ["Leave", "/hr/leave"],
      ["Salaries", "/hr/salaries"],
      ["Advances", "/hr/advances"],
      ["Appraisals", "/hr/appraisals"],
      ["Warnings", "/hr/warnings"],
      ["HR setup", "/hr/setup"],
      ["Masters", "/masters"],
      ["Fee structure", "/masters/fees"],
    ],
  },
  {
    email: "officer.lc@raiz.test",
    headings: ["Admissions", "Academics", "Finance"],
    links: [
      ["Dashboard", "/dashboard"],
      ["My page", "/my"],
      ["Submissions", "/submissions"],
      ["Students", "/students"],
      ["Fee accounts", "/fee-collection"],
      ["Payments", "/fee-collection/payments"], // roles change (7 Dec 2026): the officer reads the payments log
    ],
  },
  {
    email: "coordinator@raiz.test",
    headings: ["Academics", "HR"],
    links: [
      ["Dashboard", "/dashboard"],
      ["My page", "/my"],
      ["Allocation", "/allocate"],
      ["Divisions", "/divisions"],
      ["Students", "/students"],
      ["Appraisals", "/hr/appraisals"], // the teachers' they fill in (M18)
    ],
  },
];

for (const s of sidebars) {
  test(`the sidebar of ${s.email} lists exactly its links, groups and addresses`, async ({ page }) => {
    await page.goto("/login");
    await page.fill('input[name="email"]', s.email);
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button:has-text("Sign in")');
    await expect(page.getByTestId("dashboard-shell")).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link")).toHaveText(s.links.map(([label]) => label!));
    for (const [label, href] of s.links) {
      await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", href!);
    }
    await expect(nav.locator("p")).toHaveText(s.headings);
  });
}

test("wrong password shows an error and stays on login", async ({ page }) => {
  await page.goto("/login");
  await page.fill('input[name="email"]', "officer@raiz.test");
  await page.fill('input[name="password"]', "wrong-password-1");
  await page.click('button:has-text("Sign in")');
  await expect(page.getByRole("alert")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the staff menu opens, closes after a link, and holds Sign out", async ({ page }) => {
    await page.goto("/login");
    await page.fill('input[name="email"]', "officer@raiz.test");
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button:has-text("Sign in")');
    await expect(page.getByTestId("dashboard-shell")).toBeVisible();

    // folded: the links and Sign out wait behind Menu
    const menu = page.getByRole("button", { name: "Menu" });
    const main = page.getByRole("navigation", { name: "Main" });
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await expect(main).toBeHidden();

    await menu.click();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await main.getByRole("link", { name: "Submissions" }).click();
    await expect(page).toHaveURL(/\/submissions/);
    await expect(menu).toHaveAttribute("aria-expanded", "false"); // a followed link folds the menu
    await expect(main).toBeHidden();

    await menu.click();
    await expect(main.getByRole("link", { name: "Submissions" })).toHaveAttribute("aria-current", "page");
    await page.getByTestId("account-menu").click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("a slow page shows the loading bar, which stays after the menu folds and goes when the page arrives", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.fill('input[name="email"]', "officer@raiz.test");
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button:has-text("Sign in")');
    await expect(page.getByTestId("dashboard-shell")).toBeVisible();

    // hold the Submissions page's answer until the test lets it through
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route(/\/submissions\?_rsc=/, async (route) => {
      await held;
      await route.continue();
    });
    const bar = page.getByTestId("link-pending");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Submissions" }).click();
    await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden(); // the menu folds at once
    await expect(bar).toBeVisible(); // the bar is not inside the folded menu
    await expect(bar).toHaveCSS("opacity", "1"); // faded in
    await expect(page).not.toHaveURL(/\/submissions/);

    release();
    await expect(page.getByRole("heading", { name: "Submissions", level: 1 })).toBeVisible();
    await expect(bar).toHaveCount(0);
  });
});
