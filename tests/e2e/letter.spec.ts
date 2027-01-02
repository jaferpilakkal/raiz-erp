import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { confirmFromList, signIn, signOut, submitForm, unlock } from "./helpers";

// Screen 7 (M6): the letter comes from approval, regenerates on a printed change, and only staff with scope get it.
test.describe.configure({ mode: "serial" });

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
let v1Url = "";
let letterTab = "";

test("Approve generates letter v1; a fee change behind the switch makes v2 and keeps v1", async ({ page, browser }) => {
  const name = await submitForm(browser, "Letter", "Approve", true);
  await signIn(page, "officer.lc@raiz.test");
  const feesUrl = await confirmFromList(page, name);
  await expect(page.getByRole("link", { name: "Letter", exact: true })).toHaveCount(0); // not a link before approval
  await page.getByRole("button", { name: "Approve" }).click();
  // the letter comes from approval: the toast names it (it replaced the "On Approve" box)
  await expect(page.getByRole("status").filter({ hasText: "Approved. Admission letter v1 is ready." })).toBeVisible();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");

  await page.getByRole("link", { name: "Letter", exact: true }).click();
  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+\/letter$/);
  letterTab = page.url();
  const letter = page.getByTestId("letter");
  await expect(page.getByTestId("letter-version")).toHaveText("v1");
  await expect(letter).toContainText(/ADMISSION FORM \d{4}-\d{4}/);
  await expect(letter).toContainText(name.toUpperCase());
  await expect(letter).toContainText("Uniform fee");
  await expect(letter).toContainText("7,550"); // GRADE-3 new admission: 200 + 500 + 350 + 6,500
  await expect(letter.getByRole("img", { name: "Photo of student" })).toBeVisible();

  // Paired fields follow the letter's own width, not the window's (#89's live check): beside the version box at a
  // 1024 px window the preview is about 450 px, so one field to a row and a date on one line; at 1440 px two to a row.
  const fieldLabel = (text: string) => letter.locator("span", { hasText: new RegExp(`^${text}$`) });
  const oneLine = (text: string) =>
    fieldLabel(text)
      .locator("xpath=following-sibling::span[1]")
      .evaluate((e) => e.getBoundingClientRect().height <= parseFloat(getComputedStyle(e).lineHeight) * 1.5);
  await page.setViewportSize({ width: 1024, height: 800 });
  expect(await oneLine("Date of birth")).toBe(true);
  // at 375 px the admission block's values sit beside the photo box (#92's live check: "27-11-" over "2026")
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await oneLine("Date of admission")).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
  const [born, gender] = [await fieldLabel("Date of birth").boundingBox(), await fieldLabel("Gender").boundingBox()];
  expect(Math.abs(born!.y - gender!.y)).toBeLessThan(2); // same row
  expect(gender!.x).toBeGreaterThan(born!.x + 100);
  await page.setViewportSize({ width: 1280, height: 720 });

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download PDF", exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^admission-letter-[A-Z0-9-]+-v1\.pdf$/);
  expect(
    readFileSync(await file.path())
      .subarray(0, 5)
      .toString(),
  ).toBe("%PDF-");
  await page.getByRole("button", { name: "Print" }).click(); // the browser's print dialog opens on the frame
  await expect(page.locator("iframe#print-frame")).toHaveAttribute("src", /^\/api\/documents\/[0-9a-f-]+$/);
  v1Url = new URL(
    (await page.getByRole("link", { name: "Download PDF", exact: true }).getAttribute("href"))!,
    page.url(),
  ).pathname;

  // the uniform changes after approval: the letter regenerates as v2, v1 stays downloadable
  await page.goto(feesUrl);
  await page.getByRole("link", { name: "Fee account", exact: true }).click(); // screen 6 is closed after approval: F2 holds the fees
  await unlock(page, "Fee lines and months");
  await page.getByLabel("Uniform fee amount").fill("0");
  const lines = page.getByTestId("fee-lines");
  await lines.getByRole("button", { name: "Save" }).click(); // no payment yet: no reason, and the letter goes to v2
  await expect(lines.getByRole("button", { name: "Save" })).toHaveCount(0, { timeout: 30_000 });
  await page.goto(letterTab);
  await expect(page.getByTestId("letter-version")).toHaveText("v2");
  await expect(page.getByTestId("letter")).toContainText("7,200");
  await expect(page.getByTestId("letter-versions").locator("tbody").getByRole("row")).toHaveCount(2);
  const old = await page.request.get(v1Url);
  expect(old.status()).toBe(200);
  expect(old.headers()["content-type"]).toBe("application/pdf");

  // phone width: nothing scrolls sideways
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signOut(page);
});

test("the PDF opens only for staff with the institution in scope", async ({ page, browser }) => {
  expect(v1Url).not.toBe("");
  const anonymous = await browser.newContext();
  expect((await anonymous.request.get(v1Url)).status()).toBe(401);
  await anonymous.close();

  await signIn(page, "officer@raiz.test"); // Raiz Global only
  expect((await page.request.get(v1Url)).status()).toBe(404);
  expect((await page.request.get("/api/documents/not-a-uuid")).status()).toBe(404);
  await signOut(page);

  await signIn(page, "coordinator@raiz.test"); // Raiz Learning Centre: its cards, never a letter (ADR-067)
  expect((await page.request.get(v1Url)).status()).toBe(404);
  expect((await page.request.get(`${v1Url}?download=1`)).status()).toBe(404);
  expect((await page.goto(letterTab))?.status()).toBe(404);
});
