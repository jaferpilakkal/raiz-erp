import { expect, test, type Page } from "@playwright/test";

// Fictional local seed users (supabase/seed.sql). Run after `pnpm db:reset`.
const PASSWORD = "Test-pass-12345";
const RLC = "22222222-2222-4222-8222-222222222222";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(page.getByTestId("dashboard-shell")).toBeVisible();
}

const section = (page: Page, title: RegExp) =>
  page.locator("section", { has: page.getByRole("heading", { name: title }) });

test("super admin adds a fee type column and an amount; each section relocks on save", async ({ page }) => {
  page.on("dialog", (d) => d.accept()); // "Unlock this section?"
  await signIn(page, "admin@raiz.test");
  await page.goto(`/masters/fees?inst=${RLC}`);

  const name = `Club ${Date.now()}`; // selected fee type: no student pays it until an officer adds it
  const types = section(page, /^Fee types/);
  await types.getByRole("switch").click();
  await types.getByLabel("Name").fill(name);
  await types.getByLabel("Monthly (× 10)").check();
  await types.getByLabel(/Selected students only/).check();
  await types.getByRole("button", { name: "Save" }).click();
  await expect(types.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(types.getByRole("cell", { name, exact: true })).toBeVisible();

  const fees = section(page, /AED per grade/);
  await expect(fees.getByRole("columnheader", { name: new RegExp(name) })).toBeVisible();
  await fees.getByRole("switch").click();
  await fees.getByLabel(`${name} GRADE-9`).fill("50");
  await fees.getByRole("button", { name: "Save" }).click();
  await expect(fees.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  const grade9 = page.getByTestId("fee-table").getByRole("row", { name: /GRADE-9/ });
  await expect(grade9).toContainText("50");
  await expect(grade9).toContainText("6,800");
});

test("an amount that is not whole dirhams is refused and the section stays unlocked", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await signIn(page, "admin@raiz.test");
  await page.goto(`/masters/fees?inst=${RLC}`);
  const fees = section(page, /AED per grade/);
  await fees.getByRole("switch").click();
  await fees.getByLabel("Tuition new GRADE-1").fill("6,500");
  await fees.getByRole("button", { name: "Save" }).click();
  await expect(fees.getByRole("alert")).toHaveText("Whole dirhams only");
  await expect(fees.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await fees.getByRole("button", { name: "Cancel" }).click();
  await expect(fees.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("fee-table").getByRole("row", { name: /GRADE-1\b/ })).toContainText("6,500");
});

test("an academic coordinator cannot open masters", async ({ page }) => {
  await signIn(page, "coordinator@raiz.test");
  await expect(page.getByRole("link", { name: "Masters" })).toHaveCount(0);
  const res = await page.goto("/masters/fees");
  expect(res?.status()).toBe(404);
  await expect(page.getByText("AED per grade")).toHaveCount(0);
});
