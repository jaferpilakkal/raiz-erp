import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { signIn, signOut, unlock } from "./helpers";

// M17: the Accounts portal, in Raiz Learning Centre's books. Fictional names and figures (the wireframe's).
test.describe.configure({ mode: "serial" });
const RLC = "22222222-2222-4222-8222-222222222222";
const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });

const sql = postgres(process.env.DATABASE_URL!);
test.afterAll(async () => {
  // the other specs' fees would reach books that have started, and their staff could not be deleted then
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    for (const t of ["book_line", "book_entry", "book_item", "book_party", "books"])
      await tx`delete from ${tx(t)} where institution_id = ${RLC}`;
    await tx`delete from book_account where institution_id = ${RLC} and name in ('Example Bank', 'Example category')`;
  });
  await sql.end();
});

test("the super admin sets up the accounts and starts the books", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Setup & categories" }).click();
  await expect(page.getByRole("heading", { name: "Setup & categories", level: 1 })).toBeVisible();
  await page.getByLabel("Institution").selectOption({ label: "Raiz Learning Centre" });
  await expect(page).toHaveURL(new RegExp(`institution=${RLC}`));
  await expect(page.getByText("Accounts has not started here yet.")).toBeVisible();

  await unlock(page, "Money accounts");
  await page.getByRole("button", { name: "Add bank account" }).click();
  await page.getByLabel("New bank account").fill("Example Bank");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("row", { name: /Example Bank/ })).toContainText("Account transfers land here");

  await unlock(page, "Go-live");
  await page.getByLabel("Accounts starts on").fill(TODAY);
  await page.getByLabel("Cash in hand, amount").fill("2,000.00");
  await page.getByLabel("Example Bank, amount").fill("150,000.00");
  await page.getByLabel("VAT to reclaim, amount").fill("400.00");
  await page.getByLabel("VAT owed, amount").fill("1,900.00");
  await page.getByRole("button", { name: "Add a balance" }).click();
  await page.getByLabel("Unpaid bill, who").fill("Example Bus Company");
  await page.getByLabel("Unpaid bill, what for").fill("August transport");
  await page.getByLabel("Unpaid bill, amount").fill("3,150.00");
  await page.getByRole("button", { name: "Add a balance" }).click();
  await page.getByLabel("What it is").last().selectOption({ label: "Deposit paid" });
  await page.getByLabel("Deposit paid, who").fill("Ejari, DEWA");
  await page.getByLabel("Deposit paid, amount").fill("12,000.00");
  // the rest and the total follow what is typed
  await expect(page.getByRole("row", { name: /The rest/ })).toContainText("159,350.00");
  await expect(page.getByRole("row", { name: /^Total/ })).toContainText("164,400.00");
  await page.getByRole("button", { name: "Save" }).click();

  const list = page.getByTestId("opening");
  await expect(list.getByRole("row", { name: /Unpaid bill: Example Bus Company/ })).toContainText("3,150.00");
  await expect(list.getByRole("row", { name: /The rest/ })).toContainText("159,350.00");
  await expect(list.getByRole("row", { name: /^Total/ })).toHaveText("Total164,400.00164,400.00");

  await unlock(page, "Directors");
  await page.getByRole("button", { name: "Add director" }).click();
  await page.getByLabel("New name").fill("Khalid Example");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Khalid Example" })).toBeVisible();
  await signOut(page);
});

test("an institution admin sees their own setup, and changes only the categories", async ({ page }) => {
  await signIn(page, "admin.lc@raiz.test");
  await page.goto("/accounts/setup");
  await expect(page.getByTestId("opening")).toContainText("159,350.00");
  await expect(page.getByLabel("Institution")).toHaveCount(0);
  await expect(page.getByRole("switch")).toHaveCount(1);
  await unlock(page, "Expense categories");
  await page.getByRole("button", { name: "Add category" }).click();
  await page.getByLabel("New name").fill("Example category");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Example category")).toBeVisible();
});

test("an officer has no Accounts", async ({ page }) => {
  await signIn(page, "officer.lc@raiz.test");
  await expect(page.getByRole("link", { name: "Setup & categories" })).toHaveCount(0);
  expect((await page.goto("/accounts/setup"))?.status()).toBe(404);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("Setup fits the width", async ({ page }) => {
    await signIn(page, "admin.lc@raiz.test");
    await page.goto("/accounts/setup");
    await expect(page.getByTestId("opening")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
