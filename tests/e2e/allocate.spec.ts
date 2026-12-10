import { expect, test, type Page } from "@playwright/test";
import { confirmFromList, RUN, signIn, signOut, submitForm } from "./helpers";

// Owner, 23 Nov 2026: the coordinator allocates every new student from one list ("Submissions"), divisions are named
// under their grade ("A"), and the grade picker on screen 8 follows the institution picked.
test.describe.configure({ mode: "serial" });

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("a coordinator allocates a new student from Submissions; the row leaves the list", async ({ page, browser }) => {
  const name = await submitForm(browser, "Allocate", "A");
  const division = `Al${RUN}`;

  await signIn(page, "officer.lc@raiz.test");
  await confirmFromList(page, name);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  await signOut(page);

  await signIn(page, "coordinator@raiz.test");
  await page.getByRole("link", { name: "Allocation", exact: true }).click();
  const list = page.getByTestId("allocate");
  const row = list.getByRole("row", { name: new RegExp(name) });
  await expect(row).toContainText("Grade 3");
  // 13c.4: the filter narrows the list by grade and by name (the coordinator sees the name as text, not a link)
  const filter = page.getByRole("search", { name: "Filter allocation" });
  // a filter applies when chosen, no Search (the owner, 9 Dec 2026)
  const [picked] = await filter
    .getByRole("combobox", { name: "Grade", exact: true })
    .selectOption({ label: "Grade 3" });
  await page.waitForURL((u) => u.searchParams.get("grade") === picked);
  await expect(row).toBeVisible();
  await filter.getByLabel("Find by name").fill(`${name} no such`);
  await filter.getByRole("button", { name: "Search" }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole("link", { name: "Clear" }).click();
  await expect(row).toBeVisible();

  // the division is made under its grade, named without the grade
  await page.goto("/divisions");
  await page.getByLabel("Grade", { exact: true }).selectOption({ label: "Grade 3" });
  await page.waitForURL(/grade=/);
  await expect(page.getByTestId("divisions")).toContainText("Grade 3 divisions");
  const form = page.getByTestId("new-division");
  await form.getByRole("button", { name: "New division in Grade 3", expanded: false }).click();
  await expect(form.getByLabel("Division")).toHaveAttribute("placeholder", "A");
  await form.getByLabel("Division").fill(division);
  await form.getByLabel("Capacity").fill("25");
  await form.getByRole("button", { name: "Create division" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Division ${division} created.` })).toBeVisible(); // the toast

  await page.getByRole("link", { name: "Allocation", exact: true }).click();
  // no division is chosen for you (Q20 A): Allocate with "Choose…" sends nothing
  await expect(row.getByLabel(`Division for ${name}`)).toHaveValue("");
  // 13d.4: Allocate is disabled and quiet until a division is chosen, then it is the row's primary button
  await expect(row.getByRole("button", { name: "Allocate" })).toBeDisabled();
  await expect(row.getByRole("button", { name: "Allocate" })).toHaveAttribute("data-variant", "secondary");
  await row.getByRole("button", { name: "Allocate" }).click({ force: true });
  await expect(page.getByRole("dialog", { name: "Allocated" })).toBeHidden();
  await row.getByLabel(`Division for ${name}`).selectOption({ label: `${division}, 0 of 25` });
  await expect(row.getByRole("button", { name: "Allocate" })).toBeEnabled();
  await expect(row.getByRole("button", { name: "Allocate" })).toHaveAttribute("data-variant", "primary");
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await row.getByRole("button", { name: "Allocate" }).click();

  // Owner, 24 Nov 2026: a dialog confirms the allocation and prints this student's own ID and OT cards
  const dialog = page.getByRole("dialog", { name: "Allocated" });
  await expect(dialog).toContainText(name);
  // MetaList draws the separators, so each fact is matched on its own
  for (const fact of ["Grade 3", `Division ${division}`, "1 of 25"]) await expect(dialog).toContainText(fact);
  const cards: string[] = [];
  for (const button of ["Print ID card", "Print OT card"]) {
    await dialog.getByRole("button", { name: button }).click();
    const frame = page.locator("iframe#print-frame");
    await expect(frame).toHaveAttribute("src", /^\/api\/documents\/[0-9a-f-]{36}$/);
    const src = (await frame.getAttribute("src"))!;
    const pdf = await page.request.get(src);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toBe("application/pdf");
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
    cards.push(src);
  }
  expect(cards[0]).not.toBe(cards[1]);
  await page.setViewportSize({ width: 375, height: 800 });
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  await page.setViewportSize({ width: 1280, height: 800 });
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/allocate$/);
  await expect(list).not.toContainText(name);

  await page.goto("/divisions");
  await page.getByLabel("Grade", { exact: true }).selectOption({ label: "Grade 3" });
  await page.waitForURL(/grade=/);
  await page.getByRole("link", { name: division, exact: true }).click();
  await expect(page.getByTestId("roll")).toContainText(name);

  // Q21 A (the owner, 3 Dec 2026): later, the student's record in Students prints the same two cards
  await page.goto(`/students?status=all&q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name, exact: true }).click();
  const opened = page.getByTestId("opened");
  for (const [i, button] of ["Print ID card", "Print OT card"].entries()) {
    await opened.getByRole("button", { name: button }).click();
    await expect(page.locator("iframe#print-frame")).toHaveAttribute("src", cards[i]);
  }
  await signOut(page);

  // a Raiz Global officer: another centre's student's card is the same 404 as an unknown one
  await signIn(page, "officer@raiz.test");
  expect((await page.request.get(cards[0])).status()).toBe(404);
  await signOut(page);
});

test("the grade picker lists the grades of the institution picked; the admin's link is Allocation", async ({
  page,
}) => {
  await signIn(page, "admin@raiz.test");
  await expect(page.getByRole("link", { name: "Allocation", exact: true })).toBeVisible();
  await page.goto("/divisions");

  await page.getByLabel("Institution").selectOption({ label: "Raiz Global" });
  await page.waitForURL(/institution=/);
  await expect(page.getByLabel("Grade", { exact: true })).toContainText("KG 1");
  await expect(page.getByLabel("Grade", { exact: true })).not.toContainText("Grade 3");

  await page.getByLabel("Institution").selectOption({ label: "Raiz Learning Centre" });
  await expect(page.getByLabel("Grade", { exact: true })).toContainText("Grade 3");
  await expect(page.getByLabel("Grade", { exact: true })).not.toContainText("KG 1");
  await signOut(page);
});

// 13c.4: the filter bar narrows the list already loaded; a name opens the application for those who may review it
test("the allocation filter narrows by grade; a name links to its application", async ({ page, browser }) => {
  const name = await submitForm(browser, "AllocateFilter", "A");
  await signIn(page, "officer.lc@raiz.test");
  await confirmFromList(page, name);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  await signOut(page);

  await signIn(page, "admin@raiz.test");
  await page.goto("/allocate");
  const row = page.getByTestId("allocate").getByRole("row", { name: new RegExp(name) });
  await expect(row.getByRole("link", { name })).toHaveAttribute("href", /^\/applications\/[0-9a-f-]{36}$/);

  const filter = page.getByRole("search", { name: "Filter allocation" });
  const grade = filter.getByRole("combobox", { name: "Grade", exact: true });
  // a filter applies when chosen, no Search (the owner, 9 Dec 2026)
  const [picked] = await grade.selectOption({ label: "Grade 3" });
  await page.waitForURL((u) => u.searchParams.get("grade") === picked);
  await expect(row).toBeVisible();
  for (const row3 of await page
    .getByTestId("allocate")
    .getByRole("row")
    .all()
    .then((r) => r.slice(1)))
    await expect(row3).toContainText("Grade 3");
  const other = await grade
    .locator("option")
    .evaluateAll((o) =>
      o.map((x) => (x as HTMLOptionElement).label).filter((l) => l && l !== "All grades" && l !== "Grade 3"),
    );
  if (other.length) {
    // a filter applies when chosen, no Search (the owner, 9 Dec 2026)
    const [picked] = await grade.selectOption({ label: other[0]! });
    await page.waitForURL((u) => u.searchParams.get("grade") === picked);
    await expect(row).toHaveCount(0);
  }
  await signOut(page);
});

// 13e.4: with one grade chosen the rows get ticks and the Divisions bulk bar; nothing is ticked or chosen for you
test("several students of one grade are allocated at once; the toast says how many and links the division", async ({
  page,
  browser,
}) => {
  const names = [await submitForm(browser, "AllocateMany", "A"), await submitForm(browser, "AllocateMany", "B")];
  const division = `Am${RUN}`;
  await signIn(page, "officer.lc@raiz.test");
  for (const name of names) {
    await confirmFromList(page, name);
    await page.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByTestId("review-status")).toHaveText("Approved");
  }
  await signOut(page);

  await signIn(page, "coordinator@raiz.test");
  await page.goto("/divisions");
  await page.getByLabel("Grade", { exact: true }).selectOption({ label: "Grade 3" });
  await page.waitForURL(/grade=/);
  const form = page.getByTestId("new-division");
  await form.getByRole("button", { name: "New division in Grade 3", expanded: false }).click();
  await form.getByLabel("Division").fill(division);
  await form.getByLabel("Capacity").fill("25");
  await form.getByRole("button", { name: "Create division" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Division ${division} created.` })).toBeVisible();

  // no grade chosen: no ticks, one quiet line
  await page.goto("/allocate");
  const list = page.getByTestId("allocate");
  await expect(page.getByText("Choose a grade to allocate several at once")).toBeVisible();
  await expect(list.getByRole("checkbox")).toHaveCount(0);

  const filter = page.getByRole("search", { name: "Filter allocation" });
  // a filter applies when chosen, no Search (the owner, 9 Dec 2026)
  const [picked] = await filter
    .getByRole("combobox", { name: "Grade", exact: true })
    .selectOption({ label: "Grade 3" });
  await page.waitForURL((u) => u.searchParams.get("grade") === picked);
  await expect(page.getByText("Choose a grade to allocate several at once")).toHaveCount(0);
  for (const name of names) {
    await expect(list.getByRole("checkbox", { name: `Select ${name}` })).not.toBeChecked(); // nothing pre-ticked
    // each row keeps its own Allocate
    await expect(
      list.getByRole("row", { name: new RegExp(name) }).getByRole("button", { name: "Allocate" }),
    ).toBeVisible();
  }

  await list.getByRole("checkbox", { name: `Select ${names[0]}` }).check();
  await list.getByRole("checkbox", { name: `Select ${names[1]}` }).check();
  const bar = page.getByRole("region", { name: "Selection" });
  await expect(bar).toContainText("2 selected");
  const bulk = bar.getByRole("combobox", { name: "Move selected to" });
  await expect(bulk).toHaveValue(""); // no division is chosen for you
  await bulk.selectOption({ label: `${division}, 0 of 25` });
  await bar.getByRole("button", { name: "Allocate" }).click();

  const toast = page.getByRole("status").filter({ hasText: `Allocated 2 to ${division}.` });
  await expect(toast).toBeVisible();
  for (const name of names) await expect(list).not.toContainText(name);
  await toast.getByRole("link", { name: "Open division" }).click();
  await expect(page).toHaveURL(/\/divisions\?.*division=/);
  await expect(page.getByTestId("capacity")).toContainText("2 of 25");
  for (const name of names) await expect(page.getByTestId("roll")).toContainText(name);
  await signOut(page);
});
