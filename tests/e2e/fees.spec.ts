import { expect, test, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { confirmFromList, RUN, signIn, signOut, submitForm, unlock } from "./helpers";

// Screen 6 and bulk approve (M5). Forms come through the public form, so every run starts from fresh, fictional data.
test.describe.configure({ mode: "serial" });

const parentSubmits = (browser: Browser, label: string, photo = false) => submitForm(browser, "Fees", label, photo);

const section = (page: Page, title: string) =>
  page.locator("section", { has: page.getByRole("heading", { name: title, exact: true }) });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("Continue opens the Fees tab; a fee and a discount change behind the switch; Approve freezes the plan", async ({
  page,
  browser,
}) => {
  const name = await parentSubmits(browser, "Approve");
  await signIn(page, "officer.lc@raiz.test");
  await confirmFromList(page, name);

  // GRADE-3 new admission (FEE QUOTATIONS): 200 + 500 + 350 + 6,500
  const lines = page.getByTestId("fee-lines");
  await expect(lines.getByRole("row", { name: /Registration fee/ })).toContainText("200");
  await expect(lines.getByRole("row", { name: /Tuition fee/ })).toContainText(
    /Term 1\s*1,950\s*Term 2\s*2,600\s*Term 3\s*1,950/,
  );
  await expect(page.getByTestId("total-fee")).toHaveText("7,550");

  const fees = section(page, "Fee lines");
  await unlock(page, fees);
  await expect(fees.getByLabel("Remove Tuition fee")).toHaveCount(0); // tuition has no ✕
  await fees.getByLabel("Uniform fee amount").fill("0");
  await fees.getByRole("button", { name: "Save" }).click();
  await expect(fees.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(lines.getByRole("row", { name: /Uniform fee/ })).toContainText("standard 350");
  await expect(lines.getByRole("row", { name: /Uniform fee/ }).locator("s")).toHaveText("350"); // the old figure, struck through
  await expect(page.getByTestId("total-fee")).toHaveText("7,200");

  // fils are refused: the section stays unlocked, the box is marked, the message has focus
  await unlock(page, fees);
  await fees.getByLabel("Books & activity fee amount").fill("500.50");
  await fees.getByRole("button", { name: "Save" }).click();
  await expect(fees.getByRole("alert")).toContainText("Whole dirhams only");
  await expect(fees.getByRole("alert")).toBeFocused();
  await expect(fees.getByLabel("Books & activity fee amount")).toHaveAttribute("aria-invalid", "true");
  await expect(fees.getByLabel("Uniform fee amount")).not.toHaveAttribute("aria-invalid");
  await expect(fees.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await fees.getByRole("button", { name: "Cancel" }).click();

  // the remove control and its undo: marked, undone, marked again, saved; then kept again from the saved state
  await unlock(page, fees);
  await fees.getByRole("button", { name: "Remove Books & activity fee" }).click();
  await fees.getByRole("button", { name: "Keep Books & activity fee" }).click(); // undo before saving
  await expect(fees.getByRole("button", { name: "Remove Books & activity fee" })).toBeVisible();
  await fees.getByRole("button", { name: "Remove Books & activity fee" }).click();
  await fees.getByRole("button", { name: "Save" }).click();
  await expect(fees.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("total-fee")).toHaveText("6,700"); // 7,200 − 500
  await unlock(page, fees);
  await fees.getByRole("button", { name: "Keep Books & activity fee" }).click();
  await fees.getByRole("button", { name: "Save" }).click();
  await expect(fees.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("total-fee")).toHaveText("7,200");

  const discounts = section(page, "Discounts");
  await unlock(page, discounts);
  await discounts.getByLabel("Officer discount").fill("Staff child");
  await discounts.getByLabel("Percent").fill("5");
  await discounts.getByLabel("Flat amount (AED)").fill("100");
  await discounts.getByRole("button", { name: "Save" }).click();
  await expect(discounts.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("discounts")).toContainText("5% + AED 100");
  // 6,500 − 5% (325) − 100 = 6,075, split 1,823 · 2,430 · 1,822
  const tuition = page.getByTestId("tuition");
  await expect(tuition.getByRole("row", { name: /Staff child 5%/ })).toContainText("−AED 325");
  await expect(tuition.getByRole("row", { name: /Flat discount, Staff child/ })).toContainText("−AED 100");
  await expect(tuition).toContainText("AED 1,823, AED 2,430, AED 1,822");
  await expect(page.getByTestId("total-fee")).toHaveText("6,775");
  await expect(page.getByTestId("yearly").getByRole("row", { name: /^Year/ })).toContainText("6,775");

  // phone width: nothing scrolls sideways, locked or unlocked
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await unlock(page, fees);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await fees.getByRole("button", { name: "Cancel" }).click();
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.getByRole("button", { name: "Approve" }).click();
  // the toast says what approval made (it replaced the "On Approve" box)
  await expect(page.getByRole("status").filter({ hasText: "Approved. Admission letter v1 is ready." })).toBeVisible();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await expect(page.getByTestId("total-fee")).toHaveText("6,775"); // the frozen plan, same figures
  await page.getByRole("link", { name: "Activity" }).click();
  await expect(page.getByTestId("activity")).toContainText("Approved");

  // 13d.3: the Students list tags a discounted fee with its word beside the amount (the full hint is the tooltip)
  await page.goto(`/students?status=all&q=${encodeURIComponent(name)}`);
  const student = page.getByTestId("students").getByRole("row", { name: new RegExp(name) });
  await expect(student.getByTestId("fee-tag")).toContainText("Discount");
  await expect(student).toContainText("6,775");
  await signOut(page);
});

test("before the number and date are confirmed, Approve is disabled with its reason; confirming on Fees makes it ready", async ({
  page,
  browser,
}) => {
  const name = await parentSubmits(browser, "Unconfirmed");
  await signIn(page, "officer.lc@raiz.test");
  await page.goto(`/submissions?status=all&q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name, exact: true }).click();
  // Details points to Fees, where the officer confirms with approval
  await page.getByRole("link", { name: "Confirmed on Fees, with approval" }).click();
  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+\/fees$/);
  const approve = page.getByRole("button", { name: "Approve" });
  await expect(approve).toBeDisabled();
  await expect(approve).toHaveAccessibleDescription(/Confirm the admission number and date above to approve\./);
  await page.getByRole("button", { name: "Confirm and continue" }).first().click();
  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+\/fees$/);
  await expect(approve).toBeEnabled();
  await expect(page.getByText("Confirm the admission number and date above to approve.")).toHaveCount(0);
  await approve.click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  // Details then shows the confirmed values
  await page.getByRole("link", { name: "Details", exact: true }).click();
  await expect(page.getByTestId("officer-confirms")).toContainText(/RZ-\d{4}-\d+/);
  await signOut(page);
});

test("bulk approve takes only confirmed forms without open flags", async ({ page, browser }) => {
  const ready = [await parentSubmits(browser, "Bulk", true), await parentSubmits(browser, "Bulk", true)];
  const unconfirmed = await parentSubmits(browser, "Bulk", true);
  const noPhoto = await parentSubmits(browser, "Bulk");
  await signIn(page, "officer.lc@raiz.test");
  for (const n of [...ready, noPhoto]) await confirmFromList(page, n);

  await page.goto(`/submissions?status=all&q=${encodeURIComponent(`${RUN} Fees Bulk`)}`);
  const box = (n: string) => page.getByLabel(`Select ${n}`);
  await expect(box(unconfirmed)).toBeDisabled();
  await expect(box(noPhoto)).toBeDisabled(); // "Photo missing" is an open flag
  // the bulk bar shows only once a row is ticked, with the count
  const bar = page.getByRole("region", { name: "Selection" });
  await expect(bar).toBeHidden();
  // the header box ticks every row that can be approved, and only those
  await page.getByLabel("Select every form that can be approved").check();
  await expect(bar).toContainText("2 selected");
  for (const n of ready) await expect(box(n)).toBeChecked();
  for (const n of [unconfirmed, noPhoto]) await expect(box(n)).not.toBeChecked();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Approved 2 of 2." })).toBeVisible();
  const table = page.getByTestId("submissions");
  for (const n of ready) await expect(table.getByRole("row", { name: new RegExp(n) })).toContainText("Approved");
  await expect(table.getByRole("row", { name: new RegExp(noPhoto) })).toContainText("Submitted");
  await signOut(page);
});

test("a photo added on screen 5 clears Photo missing, so bulk approve takes the form", async ({ page, browser }) => {
  const name = await parentSubmits(browser, "Photo");
  await signIn(page, "officer.lc@raiz.test");
  const form = (await confirmFromList(page, name)).replace(/\/fees$/, "");
  const list = `/submissions?status=all&q=${encodeURIComponent(name)}`;
  const row = page.getByTestId("submissions").getByRole("row", { name: new RegExp(name) });
  await page.goto(list);
  await expect(row).toContainText("Photo missing");
  await expect(page.getByLabel(`Select ${name}`)).toBeDisabled();

  await page.goto(form);
  const photo = section(page, "Photo");
  await expect(photo).toContainText("Photo missing");
  await unlock(page, photo);
  const png = await sharp({ create: { width: 300, height: 360, channels: 3, background: "#654" } })
    .png()
    .toBuffer();
  await photo.locator('input[name="photo"]').setInputFiles({ name: "child.png", mimeType: "image/png", buffer: png });
  await photo.getByRole("button", { name: "Save" }).click();
  await expect(photo.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  const img = photo.getByRole("img", { name: `Photo of ${name}` });
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0); // the private bucket served it
  await expect(page.getByTestId("checks").getByRole("listitem").filter({ hasText: "Photo uploaded" })).toContainText(
    "Yes",
  );

  await page.goto(list);
  await expect(row).not.toContainText("Photo missing");
  await page.getByLabel(`Select ${name}`).check();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Approved 1 of 1." })).toBeVisible();
  await expect(row).toContainText("Approved");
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
