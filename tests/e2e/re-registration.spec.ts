import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { confirmFromList, signIn, signOut, submitForm } from "./helpers";

// Y2 (stage 5): the coordinator marks who stays in the same grade.
const RLC = "22222222-2222-4222-8222-222222222222";

// the seed ends at 2027–2028, so the year asked about is this spec's own, gone again with everything of it
const sql = postgres(process.env.DATABASE_URL!);
let year: string;
test.beforeAll(async () => {
  const [made] = await sql`insert into academic_year (institution_id, label, start_date, end_date, term_months)
    values (${RLC}, '2028-2029', '2028-04-01', '2029-03-31', '{7,480,3584}') returning id`;
  year = made!.id;
});
test.afterAll(async () => {
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`delete from re_registration where academic_year_id = ${year}`;
    await tx`delete from academic_year where id = ${year}`;
  });
  await sql.end();
});

test("a coordinator marks a child to stay in the same grade, and moves them up again", async ({ page, browser }) => {
  const name = await submitForm(browser, "Rereg", "A");
  await signIn(page, "officer.lc@raiz.test");
  await confirmFromList(page, name);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  expect((await page.goto("/re-registration/grades"))?.status()).toBe(404);
  await signOut(page);

  await signIn(page, "coordinator@raiz.test");
  await page.getByRole("link", { name: "Re-registration", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Re-registration", level: 1 })).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("Grade 4");
  await expect(row).toContainText("Not answered");
  await expect(row).toContainText("Grade 3, no class yet"); // all classes are shown, so each row names its own

  await row.getByRole("link", { name: "Stays", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(`${name} stays in Grade 3?`);
  await dialog.getByLabel("Note for the office").fill("Agreed with the father.");
  await dialog.getByRole("button", { name: "Stays in Grade 3" }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText("Grade 3 again");
  await expect(row).toContainText("Demo Academic Coordinator");
  await expect(row).toContainText("Agreed with the father.");

  await page.getByLabel("Show", { exact: true }).selectOption({ label: "Stays in the same grade" });
  await page.waitForURL(/show=stays/);
  await row.getByRole("button", { name: "Moves up" }).click();
  await expect(row).toHaveCount(0);

  await page.getByLabel("Show", { exact: true }).selectOption({ label: "All students" });
  await page.waitForURL(/show=all/);
  await expect(row).toContainText("Grade 4");

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

// Y5 (stage 5): the office sees who has answered, and answers for a parent who calls.
test("the officer answers for a parent who calls", async ({ page, browser }) => {
  const name = await submitForm(browser, "Rereg", "Y5");
  await signIn(page, "officer.lc@raiz.test");
  await confirmFromList(page, name);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  // open, as the daily run leaves it
  await sql`update academic_year set rereg_opens = '2026-12-01', rereg_closes = '2028-03-31', rereg_opened_at = now()
    where id = ${year}`;
  // and marked to stay by the coordinator, with a note for the office (Y2)
  await sql`insert into re_registration (student_id, enrolment_id, academic_year_id, institution_id, stays_by, stays_at, stays_note)
    select e.student_id, e.id, ${year}, e.institution_id, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', now(), 'Agreed with the father.'
    from enrolment e join application a on a.id = e.application_id where a.student_name = ${name}`;

  await page.goto("/re-registration");
  await expect(page.getByRole("heading", { name: "Re-registration", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Re-registration/ }).getByTestId("nav-count")).toHaveText(
    /^\d+ waiting$/,
  );
  await page.getByLabel("Find").fill(name);
  await page.waitForURL(/q=/);
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("Fictional Father");
  await expect(row).toContainText("Stays in Grade 3");
  await expect(row).toContainText("Agreed with the father.");

  await row.getByRole("link", { name: "Answer for the parent" }).click();
  const dialog = page.getByRole("dialog", { name: `Answer for ${name}` });
  await dialog.getByLabel("Not coming back").check();
  await dialog.getByLabel("Who said so, and how").fill("The father, by phone");
  await dialog.getByLabel("Reason").fill("Moving to another city.");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toHaveCount(0);

  await page
    .getByRole("navigation", { name: "Answer" })
    .getByRole("link", { name: /^Not coming back/ })
    .click();
  await expect(row).toContainText("Moving to another city.");
  await expect(row).toContainText("The father, by phone");

  await row.getByRole("link", { name: "Answer for the parent" }).click();
  await dialog.getByLabel("Who said so, and how").fill("The mother, at the desk");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/re-registration\/[0-9a-f-]+$/); // the sentence is not in the address
  await expect(page.getByLabel("Who said so, and how")).toHaveValue("The mother, at the desk");

  await page.setViewportSize({ width: 375, height: 800 });
  for (const path of [page.url(), "/re-registration", "/re-registration?tab=not_coming_back"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await signOut(page);
  await signIn(page, "coordinator@raiz.test");
  expect((await page.goto("/re-registration"))?.status()).toBe(404);
});

// Y10 (stage 5): a child who left in an earlier year (the seed's Leo, withdrawn in January 2026) may come back.
test("the officer opens Re-register for a child who has left, and chooses the grade and the year", async ({ page }) => {
  await signIn(page, "officer.lc@raiz.test");
  await page.goto("/students?year=2025-2026&status=withdrawn&q=Leo");
  await page.getByRole("link", { name: "Leo Fernandes", exact: true }).click();
  await page.getByRole("link", { name: "Re-register", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Leo Fernandes", level: 1 })).toBeVisible();
  await expect(page.getByText("Choose the grade and year to re-register them in.")).toBeVisible();
  await page.getByLabel("Grade and year").selectOption({ label: "Grade 5, 2027–2028, Raiz Learning Centre" });
  await expect(page.getByRole("button", { name: "Re-register Leo" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Grade 5, 2027–2028");
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // opened from another page, the way back is kept through Re-register and its picker
  const record = `/students?${new URLSearchParams({ open: page.url().split("?")[0]!.split("/").pop()!, from: "/divisions?year=2027-2028" })}`;
  await page.goto(record);
  await page.getByRole("link", { name: "Re-register", exact: true }).click();
  await page.getByLabel("Grade and year").selectOption({ label: "Grade 5, 2027–2028, Raiz Learning Centre" });
  await page.waitForURL(/to=/);
  await page.getByRole("link", { name: "Students", exact: true }).first().click();
  await page.getByTestId("opened").getByRole("link", { name: "Divisions" }).click();
  await expect(page).toHaveURL(/\/divisions\?year=2027-2028$/);
});

// Y9 (stage 5): the institution admin sees what the night of the last day does.
test("the institution admin opens Year end, and the officer cannot", async ({ page }) => {
  await signIn(page, "admin.lc@raiz.test");
  await page.goto("/students/year-end");
  await expect(page.getByRole("heading", { name: "Year end", level: 1 })).toBeVisible();
  const rows = page.getByRole("table", { name: "Children on the night" }).getByRole("row");
  await expect(rows.filter({ hasText: "Not answered" })).toBeVisible();
  const counts = await rows.locator("td:nth-child(2)").allInnerTexts();
  const all = Number(counts.pop());
  expect(counts.reduce((sum, n) => sum + Number(n), 0)).toBe(all);
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signOut(page);

  await signIn(page, "officer.lc@raiz.test");
  expect((await page.goto("/students/year-end"))?.status()).toBe(404);
});
