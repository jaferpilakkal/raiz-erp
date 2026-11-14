import { expect, type Page } from "@playwright/test";

// Fictional local seed users (supabase/seed.sql). Run after `pnpm db:reset`.
export const PASSWORD = "Test-pass-12345";

export async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(page.getByTestId("dashboard-shell")).toBeVisible();
}

export async function signOut(page: Page) {
  await page.click('button:has-text("Sign out")');
  await expect(page).toHaveURL(/\/login/);
}

/** Fills every required field. institution: "Raiz Global" (KG-1) or "Raiz Learning Centre" (GRADE-3). */
export async function fillForm(page: Page, name: string, institution: "Raiz Global" | "Raiz Learning Centre") {
  await page.locator('select[name="institutionId"]').selectOption({ label: institution });
  await page
    .locator('select[name="gradeId"]')
    .selectOption({ label: institution === "Raiz Global" ? "KG-1" : "GRADE-3" });
  await page.getByLabel("New admission").check();
  await page.getByLabel("Name of the student").fill(name);
  await page.getByLabel("Date of birth").fill("2019-04-05");
  await page.getByLabel("Gender").selectOption("girl");
  await page.getByLabel("Nationality & state").fill("Indian, Kerala");
  await page.getByLabel("Email ID").first().fill("parent@example.com");
  await page.getByLabel("Mobile number").fill("+971 50 000 0000");
  await page.getByLabel("Name of the father").fill("Fictional Father");
  await page.locator('select[name="areaId"]').selectOption({ label: "Baniyas" });
  await page.getByLabel("Villa details").fill("Villa 1, Street 2");
}
