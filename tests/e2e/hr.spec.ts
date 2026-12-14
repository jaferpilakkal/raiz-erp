import { expect, test } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";
import { RUN, signIn, signOut, unlock } from "./helpers";

// M18: the HR portal at Raiz Learning Centre. Fictional people only.
test.describe.configure({ mode: "serial" });
const NAME = `Khadija Example ${RUN}`;
const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });
const inDays = (n: number) => new Date(Date.parse(TODAY) + n * 86_400_000).toISOString().slice(0, 10);
let profile = "";

test.afterAll(async () => {
  const sql = postgres(process.env.DATABASE_URL!);
  const people = sql`select id from staff_member where full_name = ${NAME}`;
  await sql`delete from staff_file where staff_id in (${people})`;
  await sql`delete from staff_salary where staff_id in (${people})`;
  await sql`delete from staff_member where full_name = ${NAME}`;
  await sql`delete from hr_list_item where name = ${`Nurse ${RUN}`}`;
  await sql.end();
});

test("HR adds a staff member, and the profile opens", async ({ page }) => {
  await signIn(page, "hr.lc@raiz.test");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Staff" }).click();
  await page.getByRole("link", { name: "Add staff" }).click();
  await page.getByLabel("Full name").fill(NAME);
  await page.getByLabel("Date of birth").fill("1996-06-09");
  await page.getByLabel("Gender").selectOption("Female");
  await page.getByLabel("Nationality").fill("Indian");
  await page.getByLabel("Mobile").fill("50 000 0002");
  await page.getByLabel("Emergency contact number").fill("50 000 0003");
  await page.getByLabel("Job title").selectOption("Office assistant");
  await page.getByLabel("Department").selectOption("Office");
  await page.getByLabel("Joining date").fill(TODAY);
  await page.getByLabel("Basic salary").fill("2200");
  await page.getByLabel("Housing allowance, 0 if none").fill("900");
  await page.getByLabel("Transport allowance, 0 if none").fill("400");
  await expect(page.getByText("Total AED 3,500")).toBeVisible();
  await page.getByLabel("Bank", { exact: true }).fill("Example Bank");
  await page.getByLabel("IBAN").fill("AE08 0331 2345 6789 0123 456");
  const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#456" } })
    .png()
    .toBuffer();
  await page.getByLabel("Visa", { exact: true }).setInputFiles({ name: "visa.png", mimeType: "image/png", buffer: png }); // prettier-ignore
  await page.getByLabel("Visa expires").fill(inDays(15));
  await expect(page.getByRole("button", { name: "Remove visa.png from Visa" })).toBeVisible(); // it was sent
  // a mistyped IBAN is refused, and what was typed stays
  await page.getByRole("button", { name: "Add staff member" }).click();
  await expect(page.getByText("The IBAN's check digits do not match")).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveValue(NAME);
  await page.getByLabel("IBAN").fill("AE07 0331 2345 6789 0123 456");
  await page.getByRole("button", { name: "Add staff member" }).click();

  await expect(page.getByRole("heading", { name: NAME, level: 1 })).toBeVisible();
  profile = page.url();
  await expect(page.getByTestId("salary").getByRole("row").nth(1)).toContainText("now2,2009004003,500");
  const visa = page.getByTestId("documents").getByRole("row", { name: /^Visa/ });
  await expect(visa).toContainText("15 days");
  const [file] = await Promise.all([page.waitForEvent("popup"), visa.getByRole("link", { name: "Open Visa" }).click()]);
  await file.close();

  await page.getByRole("link", { name: "Staff" }).first().click();
  const row = page.getByTestId("staff").getByRole("row", { name: new RegExp(NAME) });
  await expect(row).toContainText("Visa, 15 days");
  await expect(row).toContainText("no ministry number yet");
});

test("a raise goes in behind its switch, and the months before keep theirs", async ({ page }) => {
  await signIn(page, "hr.lc@raiz.test");
  await page.goto(profile);
  await unlock(page, "Salary");
  await page.getByLabel("From").selectOption({ index: 3 }); // two months from now
  await page.getByLabel("Basic salary").fill("2500");
  await page.getByRole("button", { name: "Save" }).click();
  const rows = page.getByTestId("salary").getByRole("row");
  await expect(rows.nth(1)).toContainText("2,5009004003,800");
  await expect(rows.nth(2)).toContainText("now2,2009004003,500");
});

test("HR keeps the short lists, and a new job title can be chosen", async ({ page }) => {
  await signIn(page, "hr.lc@raiz.test");
  await page.goto("/hr/setup");
  await unlock(page, "Short lists");
  await page.getByRole("button", { name: "Add job title" }).click();
  await page.getByLabel("Add job title: name").fill(`Nurse ${RUN}`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`Office assistant · Nurse ${RUN}`)).toBeVisible();
  await page.goto(profile);
  await unlock(page, "Job");
  await page.getByLabel("Job title").selectOption(`Nurse ${RUN}`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`Nurse ${RUN}`)).toBeVisible();
});

test("the institution admin reads a profile and changes nothing; the coordinator has none", async ({ page }) => {
  await signIn(page, "admin.lc@raiz.test");
  await page.goto(profile);
  await expect(page.getByRole("heading", { name: NAME, level: 1 })).toBeVisible();
  await expect(page.getByRole("switch")).toHaveCount(0);
  await page.goto("/hr/staff");
  await expect(page.getByRole("link", { name: "Add staff" })).toHaveCount(0);
  await signOut(page);
  await signIn(page, "coordinator@raiz.test");
  await expect(page.getByRole("link", { name: "Staff", exact: true })).toHaveCount(0);
  for (const path of [profile, "/hr/staff", "/hr/staff/new", "/hr/setup"])
    expect((await page.goto(path))?.status(), path).toBe(404);
});
