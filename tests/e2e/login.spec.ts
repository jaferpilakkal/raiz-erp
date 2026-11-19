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
    await page.click('button:has-text("Sign out")');
    await expect(page).toHaveURL(/\/login/);
  });
}

test("wrong password shows an error and stays on login", async ({ page }) => {
  await page.goto("/login");
  await page.fill('input[name="email"]', "officer@raiz.test");
  await page.fill('input[name="password"]', "wrong-password-1");
  await page.click('button:has-text("Sign in")');
  await expect(page.getByRole("alert")).toBeVisible();
});

test("lock switch asks once, relocks on save", async ({ page }) => {
  await page.goto("/login");
  await page.fill('input[name="email"]', "admin@raiz.test");
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(page.getByTestId("dashboard-shell")).toBeVisible(); // session cookie set before navigating
  await page.goto("/lock-demo");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("switch").click();
  await page.fill('input[name="name"]', "Zainab Example");
  await page.click('button:has-text("Save")');
  await expect(page.getByTestId("demo-view")).toHaveText("Zainab Example");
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
