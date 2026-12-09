import { expect, test, type Page } from "@playwright/test";
import { confirmFromList, RUN, signIn, signOut, submitForm } from "./helpers";

// Screen 9 (M8): allocation generates both cards; the coordinator previews and prints them.
test.describe.configure({ mode: "serial" });

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("allocating generates both cards; screen 9 previews them and prints each kind as a PDF; others get 404", async ({
  page,
  browser,
  request,
}) => {
  // "… Cards A 2" comes first on the roll and has no photo; "… Cards B 1" has one
  const withPhoto = await submitForm(browser, "Cards", "B", true);
  const noPhoto = await submitForm(browser, "Cards", "A");
  const division = `Cards${RUN}`;

  await signIn(page, "officer.lc@raiz.test");
  for (const name of [withPhoto, noPhoto]) {
    await confirmFromList(page, name);
    await page.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByTestId("review-status")).toHaveText("Approved");
  }
  await signOut(page);

  await signIn(page, "coordinator@raiz.test");
  await page.goto("/divisions");
  await page.getByLabel("Grade", { exact: true }).selectOption({ label: "Grade 3" });
  await page.waitForURL(/grade=/); // a picker reloads the page on change
  const form = page.getByTestId("new-division");
  await form.getByRole("button", { name: "New division", expanded: false }).click();
  await form.getByLabel("Division").fill(division);
  await form.getByLabel("Capacity").fill("25");
  await form.getByRole("button", { name: "Create division" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Division ${division} created.` })).toBeVisible(); // the toast
  await page.getByRole("link", { name: division, exact: true }).click();

  const queue = page.getByTestId("queue");
  // the note is on its hint now; a late focus move (the page settling) can close the tooltip, so focus until it holds
  const hint = queue.getByRole("button", { name: "About allocation" });
  await expect(async () => {
    await hint.blur();
    await hint.focus();
    await expect(page.getByRole("tooltip").first()).toContainText("ID card and OT card generated for each student.", {
      timeout: 1000,
    });
  }).toPass({ timeout: 10000 });
  await page.getByLabel(`Select ${withPhoto}`).check();
  await page.getByLabel(`Select ${noPhoto}`).check();
  await queue.locator('select[name="divisionId"]').selectOption({ label: division });
  await queue.getByRole("button", { name: "Allocate" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Allocated 2 to ${division}.` })).toBeVisible(); // the toast
  await expect(page.getByTestId("roll")).toContainText("Photo missing");

  // the division record prints each card with its own button (owner, 7 Dec 2026)
  for (const [button, kind] of [
    ["Print ID cards", "id"],
    ["Print OT cards", "ot"],
  ]) {
    await page.getByTestId("roll").getByRole("button", { name: button }).click();
    await expect(page.locator("iframe#print-frame")).toHaveAttribute(
      "src",
      new RegExp(`^/api/divisions/[0-9a-f-]+/cards/${kind}$`),
    );
  }

  await page.getByRole("link", { name: "View cards" }).click();
  await expect(page).toHaveURL(/\/divisions\/[0-9a-f-]+\/cards$/);
  const divisionId = page.url().match(/divisions\/([0-9a-f-]+)\/cards/)![1];

  const id = page.getByTestId("id-card");
  await expect(id).toContainText(noPhoto);
  await expect(id).toContainText(`GRADE-3 · ${division}`);
  await expect(id).toContainText("If found, return to the school office");
  await expect(id.getByText("Photo", { exact: true })).toBeVisible(); // the placeholder
  // the QR holds the student's and the parents' details now (the owner, 8 Dec 2026); its name says whose it is
  await expect(id.getByRole("img", { name: /^QR code: Name: .+, Admission no\.: RZ-\d{4}-\d{3}$/ })).toBeVisible();
  const ot = page.getByTestId("ot-card");
  await expect(ot).toContainText("Parent card · Raiz Learning Centre");
  await expect(ot).toContainText("Fictional Father");
  await expect(ot).toContainText("Baniyas");
  await expect(ot).toContainText("Present at pickup");
  const counts = page.getByTestId("card-counts");
  await expect(counts.getByRole("row", { name: /ID cards/ })).toContainText("2 generated");
  await expect(counts.getByRole("row", { name: /OT cards/ })).toContainText("2 generated");
  await expect(counts.getByRole("row", { name: /Photo missing/ })).toContainText("1");

  for (const [button, kind] of [
    ["Print ID cards", "id"],
    ["Print OT cards", "ot"],
  ]) {
    await page.getByRole("button", { name: button }).click();
    const src = `/api/divisions/${divisionId}/cards/${kind}`;
    await expect(page.locator("iframe#print-frame")).toHaveAttribute("src", src);
    const pdf = await page.request.get(src);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toBe("application/pdf");
    const body = (await pdf.body()).toString("latin1");
    expect(body.slice(0, 5)).toBe("%PDF-");
    // one card per page of the card's own size, 85.6 × 54 mm (the owner, 8 Dec 2026): two students, two pages
    const boxes = [...body.matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g)];
    expect(boxes.map(([, w, h]) => [Math.round(Number(w)), Math.round(Number(h))])).toEqual([
      [243, 153],
      [243, 153],
    ]);
  }
  expect((await page.request.get(`/api/divisions/${divisionId}/cards/xx`)).status()).toBe(404);
  expect((await request.get(`/api/divisions/${divisionId}/cards/id`)).status()).toBe(401); // no session

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  // a long name wraps as on the printed card, never clipped (code review, M8)
  const name = page.getByTestId("id-card").getByText(noPhoto, { exact: true });
  expect(await name.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signOut(page);

  // a Raiz Global officer: another centre's division, and screen 9 is not an officer's screen
  await signIn(page, "officer@raiz.test");
  expect((await page.request.get(`/api/divisions/${divisionId}/cards/id`)).status()).toBe(404);
  expect((await page.goto(`/divisions/${divisionId}/cards`))?.status()).toBe(404);
});
