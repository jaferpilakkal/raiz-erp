import { expect, test, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { fillForm, signIn, signOut } from "./helpers";

// Screen 6 and bulk approve (M5). Forms come through the public form, so every run starts from fresh, fictional data.
const RUN = Date.now().toString(36);
let nth = 0;

test.describe.configure({ mode: "serial" });

/** A parent submits a Raiz Learning Centre GRADE-3 form (own rate-limit window), with a photo if asked. */
async function parentSubmits(browser: Browser, label: string, photo = false) {
  const name = `E2E ${RUN} Fees ${label} ${++nth}`;
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `e2e-fees-${RUN}-${nth}` } });
  const page = await ctx.newPage();
  await page.goto("/apply");
  await fillForm(page, name, "Raiz Learning Centre");
  if (photo) {
    const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#456" } })
      .png()
      .toBuffer();
    await page.setInputFiles('input[name="photo"]', { name: "photo.png", mimeType: "image/png", buffer: png });
  }
  await page.getByRole("button", { name: "Submit admission form" }).click();
  await expect(page.getByTestId("reference")).toBeVisible();
  await ctx.close();
  return name;
}

/** Opens the form from the list and confirms it on screen 5: Continue now opens the Fees tab. */
async function confirmFromList(page: Page, name: string) {
  await page.goto(`/submissions?q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name: `Review ${name}` }).click();
  await page.getByRole("button", { name: "Continue to fees →" }).click();
  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+\/fees$/);
  return page.url();
}

const section = (page: Page, title: string) =>
  page.locator("section", { has: page.getByRole("heading", { name: title, exact: true }) });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("Continue opens the Fees tab; a fee and a discount change behind the switch; Approve freezes the plan", async ({
  page,
  browser,
}) => {
  const name = await parentSubmits(browser, "Approve");
  page.on("dialog", (d) => d.accept()); // "Unlock this section?"
  await signIn(page, "officer.lc@raiz.test");
  await confirmFromList(page, name);

  // GRADE-3 new admission (FEE QUOTATIONS): 200 + 500 + 350 + 6,500
  const lines = page.getByTestId("fee-lines");
  await expect(lines.getByRole("row", { name: /Registration fee/ })).toContainText("200");
  await expect(lines.getByRole("row", { name: /Tuition fee/ })).toContainText("1,950 · 2,600 · 1,950");
  await expect(page.getByTestId("total-fee")).toHaveText("7,550");

  const fees = section(page, "E2E's fees");
  await fees.getByRole("switch").click();
  await expect(fees.getByLabel("Remove Tuition fee")).toHaveCount(0); // tuition has no ✕
  await fees.getByLabel("Uniform fee amount").fill("0");
  await fees.getByRole("button", { name: "Save" }).click();
  await expect(fees.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(lines.getByRole("row", { name: /Uniform fee/ })).toContainText("standard 350");
  await expect(page.getByTestId("total-fee")).toHaveText("7,200");

  // fils are refused: the section stays unlocked, the box is marked, the message has focus
  await fees.getByRole("switch").click();
  await fees.getByLabel("Books & activity fee amount").fill("500.50");
  await fees.getByRole("button", { name: "Save" }).click();
  await expect(fees.getByRole("alert")).toContainText("Whole dirhams only");
  await expect(fees.getByRole("alert")).toBeFocused();
  await expect(fees.getByLabel("Books & activity fee amount")).toHaveAttribute("aria-invalid", "true");
  await expect(fees.getByLabel("Uniform fee amount")).not.toHaveAttribute("aria-invalid");
  await expect(fees.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await fees.getByRole("button", { name: "Cancel" }).click();

  const discounts = section(page, "Discounts");
  await discounts.getByRole("switch").click();
  await discounts.getByLabel("Officer discount").fill("Staff child");
  await discounts.getByLabel("Percent").fill("5");
  await discounts.getByLabel("Flat amount (AED)").fill("100");
  await discounts.getByRole("button", { name: "Save" }).click();
  await expect(discounts.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("discounts")).toContainText("5% + AED 100");
  // 6,500 − 5% (325) − 100 = 6,075, split 1,823 · 2,430 · 1,822
  const tuition = page.getByTestId("tuition");
  await expect(tuition.getByRole("row", { name: /Staff child 5%/ })).toContainText("−325");
  await expect(tuition.getByRole("row", { name: /Flat discount, Staff child/ })).toContainText("−100");
  await expect(tuition).toContainText("1,823 · 2,430 · 1,822");
  await expect(page.getByTestId("total-fee")).toHaveText("6,775");
  await expect(page.getByTestId("yearly").getByRole("row", { name: /^Year/ })).toContainText("6,775");

  // phone width: nothing scrolls sideways, locked or unlocked
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await fees.getByRole("switch").click();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await fees.getByRole("button", { name: "Cancel" }).click();
  await page.setViewportSize({ width: 1280, height: 800 });

  await expect(page.getByTestId("on-approve")).toContainText("stops following the fee structure");
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await expect(page.getByTestId("total-fee")).toHaveText("6,775"); // the frozen plan, same figures
  await page.getByRole("link", { name: "Activity log" }).click();
  await expect(page.getByTestId("activity")).toContainText("Approved");
  await signOut(page);
});

test("bulk approve takes only confirmed forms without open flags", async ({ page, browser }) => {
  const ready = [await parentSubmits(browser, "Bulk", true), await parentSubmits(browser, "Bulk", true)];
  const unconfirmed = await parentSubmits(browser, "Bulk", true);
  const noPhoto = await parentSubmits(browser, "Bulk");
  await signIn(page, "officer.lc@raiz.test");
  for (const n of [...ready, noPhoto]) await confirmFromList(page, n);

  await page.goto(`/submissions?q=${encodeURIComponent(`${RUN} Fees Bulk`)}`);
  const box = (n: string) => page.getByLabel(`Select ${n}`);
  await expect(box(unconfirmed)).toBeDisabled();
  await expect(box(noPhoto)).toBeDisabled(); // "Photo missing" is an open flag
  // the header box ticks every row that can be approved, and only those
  await page.getByLabel("Select every form that can be approved").check();
  for (const n of ready) await expect(box(n)).toBeChecked();
  for (const n of [unconfirmed, noPhoto]) await expect(box(n)).not.toBeChecked();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Approved 2 of 2." })).toBeVisible();
  const table = page.getByTestId("submissions");
  for (const n of ready) await expect(table.getByRole("row", { name: new RegExp(n) })).toContainText("Approved");
  await expect(table.getByRole("row", { name: new RegExp(noPhoto) })).toContainText("Submitted");
  await signOut(page);
});

test("a coordinator cannot open the Fees tab; an officer of another institution gets the same 404", async ({
  page,
  browser,
}) => {
  const name = await parentSubmits(browser, "Scope");
  await signIn(page, "officer.lc@raiz.test");
  const url = await confirmFromList(page, name);
  await signOut(page);
  for (const email of ["coordinator@raiz.test", "officer@raiz.test"]) {
    await signIn(page, email);
    expect((await page.goto(url))?.status(), email).toBe(404);
    await signOut(page);
  }
});
