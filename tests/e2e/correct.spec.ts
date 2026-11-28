import { expect, test, type Page } from "@playwright/test";
import { confirmFromList, RUN, signIn, signOut, submitForm } from "./helpers";

// Owner decision, 23 Nov 2026 ("Option A", ADR-023): an approved student's grade is corrected behind "Officer
// confirms"' switch on screen 5; the new fees are shown before saving, and an Enrolled student goes back to screen 8's
// "Approved, no division yet" under the new grade.
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("an officer corrects an Enrolled student's grade: checks the new fees, and the student waits for a division", async ({
  page,
  browser,
}) => {
  const name = await submitForm(browser, "Correct", "A"); // Raiz Learning Centre, GRADE-3
  const divisionName = `Cr${RUN}`;
  page.on("dialog", (d) => d.accept()); // "Unlock this section?"

  await signIn(page, "officer.lc@raiz.test");
  const review = (await confirmFromList(page, name)).replace(/\/fees$/, "");
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  await signOut(page);

  // the coordinator places the student in a GRADE-3 division
  await signIn(page, "coordinator@raiz.test");
  const show = async (grade: string) => {
    await page.goto("/divisions");
    await page.getByLabel("Grade").selectOption({ label: grade });
    await page.waitForURL(/grade=/); // a picker reloads the page on change
    await expect(page.getByTestId("divisions")).toContainText(`${grade} divisions`);
  };
  await show("GRADE-3");
  const form = page.getByTestId("new-division");
  if (!(await form.getByLabel("Division").isVisible())) await form.getByText("+ New division").click();
  await form.getByLabel("Division").fill(divisionName);
  await form.getByLabel("Capacity").fill("25");
  await form.getByRole("button", { name: "Create division" }).click();
  await expect(form).toContainText(`Division ${divisionName} created.`);
  await page.getByRole("link", { name: `Open ${divisionName}` }).click();
  const queue = page.getByTestId("queue");
  await page.getByLabel(`Select ${name}`).check();
  await queue.locator('select[name="divisionId"]').selectOption({ label: divisionName });
  await queue.getByRole("button", { name: "Allocate" }).click();
  await expect(queue).toContainText(`Allocated 1 to ${divisionName}.`);
  await signOut(page);

  // screen 5: GRADE-3 → GRADE-7; the first Save answers with the new fees
  await signIn(page, "officer.lc@raiz.test");
  await page.goto(review);
  const confirm = page.locator("section").filter({ has: page.getByRole("heading", { name: "Officer confirms" }) });
  await confirm.getByRole("switch", { name: "Unlock Officer confirms" }).click();
  await expect(confirm.locator('input[name="admissionNo"]')).toHaveCount(0); // a number is for life
  await confirm.locator('select[name="gradeId"]').selectOption({ label: "Raiz Junior Scholar · GRADE-7" });
  await confirm.getByRole("button", { name: "Save" }).click();
  const check = confirm.getByTestId("fee-check");
  await expect(confirm.getByRole("alert")).toContainText("Check the new fees");
  await expect(check.getByRole("row", { name: /Tuition fee/ })).toContainText("6,500");
  await expect(check.getByRole("row", { name: /Tuition fee/ })).toContainText("6,800");
  await expect(check.getByRole("row", { name: /Books/ })).toContainText("600");
  await expect(check.getByTestId("fee-check-totals").getByRole("row", { name: /Year/ })).toBeVisible();
  await expect(check).toContainText(`${divisionName} is a division of the old grade`);

  await page.setViewportSize({ width: 375, height: 800 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });

  // ticked, but the fees move before the Save (a one-time fee added on F2 by the super admin): a fresh preview, unticked
  const tick = check.getByLabel("I have checked the new fees");
  await tick.check();
  const other = await (await browser.newContext()).newPage();
  other.on("dialog", (d) => d.accept());
  await signIn(other, "admin@raiz.test");
  await other.goto(`${review}/fees`);
  await other.getByRole("link", { name: "Open fees" }).click();
  await other.getByRole("switch", { name: "Unlock Fee lines and months" }).click();
  await other.getByRole("button", { name: "+ Add fee" }).click();
  await other.locator('input[name="add.label"]').fill("School trip");
  await other.locator('select[name="add.basis"]').selectOption("one_time");
  await other.locator('input[name="add.amount"]').fill("150");
  const lines = other.getByTestId("fee-lines");
  await lines.getByRole("button", { name: "Save" }).click();
  await expect(lines.getByRole("button", { name: "Save" })).toHaveCount(0, { timeout: 30_000 });
  await other.context().close();
  await confirm.getByRole("button", { name: "Save" }).click();
  await expect(confirm.getByRole("alert")).toContainText("changed since you saw them");
  await expect(tick).not.toBeChecked();

  await tick.check();
  await confirm.getByRole("button", { name: "Save" }).click();
  await expect(confirm.getByRole("status")).toContainText("back in Approved, no division yet");
  await expect(confirm.getByTestId("officer-confirms")).toContainText("GRADE-7");
  await signOut(page);

  // screen 8: the student waits under GRADE-7's "Approved, no division yet"
  await signIn(page, "coordinator@raiz.test");
  await show("GRADE-7");
  await expect(page.getByTestId("queue")).toContainText(name);
});
