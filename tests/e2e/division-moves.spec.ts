import { expect, test, type Page } from "@playwright/test";
import { confirmFromList, RUN, signIn, signOut, submitForm, unlock } from "./helpers";

// Owner decision, 23 Nov 2026 (ADR-022): a division is renamed behind its record's switch (screen 8), and an Enrolled
// student moves to another division of the grade behind the student record's switch (screen 12).
test.describe.configure({ mode: "serial" });

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("a coordinator renames a division (screen 9 prints the new name) and moves a student to another division", async ({
  page,
  browser,
}) => {
  // "… Moves A 1" comes first on the roll, so screen 9 previews their cards
  const stays = await submitForm(browser, "Moves", "A");
  const moves = await submitForm(browser, "Moves", "B");
  const [first, second, renamed] = [`Mv${RUN}-1`, `Mv${RUN}-2`, `Mv${RUN}-R`];

  await signIn(page, "officer.lc@raiz.test");
  for (const name of [stays, moves]) {
    await confirmFromList(page, name);
    await page.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByTestId("review-status")).toHaveText("Approved");
  }
  await signOut(page);

  await signIn(page, "coordinator@raiz.test");
  const showGrade3 = async () => {
    await page.goto("/divisions");
    await page.getByLabel("Grade", { exact: true }).selectOption({ label: "Grade 3" });
    await page.waitForURL(/grade=/); // a picker reloads the page on change
    await expect(page.getByTestId("divisions")).toContainText("Grade 3 divisions");
  };
  await showGrade3();
  for (const division of [first, second]) {
    const form = page.getByTestId("new-division");
    if (!(await form.getByLabel("Division").isVisible()))
      await form.getByRole("button", { name: "New division", expanded: false }).click();
    await form.getByLabel("Division").fill(division);
    await form.getByLabel("Capacity").fill("25");
    await form.getByRole("button", { name: "Create division" }).click();
    await expect(page.getByRole("status").filter({ hasText: `Division ${division} created.` })).toBeVisible(); // the toast
    // the toast is raised as the action returns, a moment before React resets the form: wait for the reset
    await expect(form.getByLabel("Division")).toHaveValue("");
  }
  await page.getByRole("link", { name: first, exact: true }).click();
  const queue = page.getByTestId("queue");
  await page.getByLabel(`Select ${stays}`).check();
  await page.getByLabel(`Select ${moves}`).check();
  await queue.locator('select[name="divisionId"]').selectOption({ label: first });
  await queue.getByRole("button", { name: "Allocate" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Allocated 2 to ${first}.` })).toBeVisible(); // the toast

  // the rename: behind the division record's switch, relocked on save
  const record = page.getByTestId("division-record");
  await unlock(page, record);
  await record.getByLabel("Division", { exact: true }).fill(renamed);
  await record.getByRole("button", { name: "Save" }).click();
  await expect(record.getByRole("heading", { name: `Division ${renamed}` })).toBeVisible();
  await expect(record.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("divisions")).not.toContainText(first);

  // screen 9: the cards are a new version, printing the new name
  await page.getByRole("link", { name: "View cards" }).click();
  await expect(page).toHaveURL(/\/divisions\/[0-9a-f-]+\/cards$/);
  await expect(page.getByTestId("id-card")).toContainText(stays);
  await expect(page.getByTestId("id-card")).toContainText(`GRADE-3 · ${renamed}`);
  await expect(page.getByTestId("ot-card")).toContainText(`GRADE-3 · ${renamed}`);
  await page.goBack();

  // the move: from the roll to the student's record (screen 12), behind the Division switch
  await page.getByTestId("roll").getByRole("link", { name: moves }).click();
  await expect(page.getByTestId("record-title")).toContainText(moves);
  const division = page
    .getByTestId("opened")
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Division", exact: true }) });
  await expect(division).toContainText(`Grade 3 ${renamed}`);
  await unlock(page, division);
  await division.getByRole("combobox", { name: "Division", exact: true }).selectOption({ label: second });
  await division.getByRole("button", { name: "Save" }).click();
  await expect(division).toContainText(`Grade 3 ${second}`);
  await expect(division.getByRole("switch")).toHaveAttribute("aria-checked", "false");

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });

  // the rolls follow: the student shows in the new division's roll and has left the old one
  await showGrade3();
  await page.getByRole("link", { name: second, exact: true }).click();
  await expect(page.getByTestId("roll")).toContainText(moves);
  await expect(page.getByTestId("roll")).not.toContainText(stays);
  await page.getByRole("link", { name: renamed, exact: true }).click();
  await expect(page.getByTestId("roll")).toContainText(stays);
  await expect(page.getByTestId("roll")).not.toContainText(moves);
  await signOut(page);

  // an officer opens the same student: no Division switch (placing a student is the coordinator's step)
  await signIn(page, "officer.lc@raiz.test");
  await page.goto(`/students?status=all&q=${encodeURIComponent(moves)}`);
  await page.getByRole("link", { name: moves, exact: true }).click();
  await expect(page.getByTestId("record-title")).toContainText(`Grade 3 ${second}`);
  await expect(page.getByRole("heading", { name: "Division", exact: true })).toHaveCount(0);
});
