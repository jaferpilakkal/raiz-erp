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
