import { expect, test } from "@playwright/test";
import { comeBack, confirmFromList, signIn, submitForm, unlock } from "./helpers";

// An open page is brought up to date when one comes back to it, but never under something half done: a save carries
// the version its reader saw. The refresh itself, and an open window, are in transport.spec.
test("coming back refreshes a list, but not a ticked row, an unlocked section or a form", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const name = await submitForm(browser, "Return", "A", true);
  await signIn(page, "officer.lc@raiz.test");
  const record = (await confirmFromList(page, name)).replace(/\/fees$/, "");

  await page.goto(`/submissions?status=all&q=${encodeURIComponent(name)}`);
  const row = page.getByRole("checkbox", { name: `Select ${name}` });
  await expect(row).toBeEnabled();
  expect(await comeBack(page)).toBe(true);
  await row.check();
  expect(await comeBack(page)).toBe(false);
  await expect(row).toBeChecked();
  await row.uncheck();
  expect(await comeBack(page)).toBe(true);

  await page.goto(record);
  await unlock(page, "Father");
  await expect(page.locator('[data-unlocked="true"]')).toHaveCount(1);
  expect(await comeBack(page)).toBe(false);

  // a form that stands on its page, in no window and behind no switch
  await page.goto("/submissions/new");
  await expect(page.locator('input[name="studentName"]')).toBeVisible();
  expect(await comeBack(page)).toBe(false);
});
