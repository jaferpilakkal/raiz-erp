import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import { xlsxRows } from "../xlsx";
import { fillForm, landed, owedBefore, PASSWORD, RUN, sendForm, signIn, signOut } from "./helpers";

// M11 task 9: Fee collection › Students (F1) and a student's fees (F2), read-only. Fictional students submitted through
// the public form and approved by the officers; the accountant is made straight in the database for this run.
test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const sql = postgres(process.env.DATABASE_URL!);
const EMAIL = `fee-accountant-${RUN}@example.com`;
const names = {
  imran: `Muhammad Imran ${RUN}`,
  saleh: `Muhannad Saleh ${RUN}`,
  layla: `Layla Muhanna ${RUN}`,
  joiner: `Joiner Hana ${RUN}`,
  placed: `Placed Noor ${RUN}`,
  rzg: `Global Zayed ${RUN}`,
};
let userId = "";
let placedEnrolment = "";
let rzgEnrolment = "";

/** The accountant starts on the portal menu; the list is in Fee collection, and these tests begin on it. */
async function signInAccountant(page: Page) {
  await page.goto("/login");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(landed(page)).toBeVisible();
  await page.goto("/fee-collection");
  await expect(page).toHaveURL(/\/fee-collection$/);
  // the list opens on Pending (the owner, 9 Dec 2026), and before the year starts nothing is due: these tests read All
  await expect(
    page.getByRole("navigation", { name: "Payment" }).getByRole("link", { name: /^Pending/ }),
  ).toHaveAttribute("aria-current", "page");
  await page.goto("/fee-collection?payment=all");
}

/** Opens a list's Export menu; tried again until the page is live (a click before hydration does nothing). */
const openExport = (page: Page) =>
  expect(async () => {
    if (!(await page.getByRole("menu").isVisible())) await page.getByTestId("export").click();
    await expect(page.getByRole("menu")).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });

/**
 * Picks an option of a filter and waits for the reload it causes; tried again until the page is live. By role: the
 * label wraps its select, so its text holds the options too and `getByLabel(…, { exact })` finds nothing.
 */
const pick = (page: Page, label: string, option: string, url: RegExp) =>
  expect(async () => {
    await page.getByRole("combobox", { name: label, exact: true }).selectOption({ label: option });
    await expect(page).toHaveURL(url, { timeout: 2000 });
  }).toPass({ timeout: 15000 });

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** A parent submits a form for `name` (own rate-limit window). */
async function submitNamed(browser: Browser, name: string, institution: "Raiz Global" | "Raiz Learning Centre") {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `e2e-fee-${RUN}-${name}` } });
  const page = await ctx.newPage();
  await page.goto("/apply");
  await fillForm(page, name, institution);
  await sendForm(page);
  await expect(page.getByTestId("reference")).toBeVisible();
  await ctx.close();
}

/** The officer confirms the form (with `date` when given) and approves it. */
async function approve(page: Page, name: string, date?: string) {
  await page.goto(`/submissions?status=all&q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name, exact: true }).click();
  await page.getByRole("link", { name: "Fees", exact: true }).click();
  if (date) await page.getByLabel("Admission date").fill(date);
  await page.getByRole("button", { name: "Confirm and continue" }).first().click();
  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+\/fees$/);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
}

const enrolmentOf = async (name: string) =>
  (
    await sql<{ id: string }[]>`select e.id from enrolment e join application a on a.id = e.application_id
      where a.student_name = ${name}`
  )[0]!.id;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000); // six forms and six approvals
  for (const n of [names.imran, names.saleh, names.layla, names.joiner, names.placed])
    await submitNamed(browser, n, "Raiz Learning Centre");
  await submitNamed(browser, names.rzg, "Raiz Global");

  const [{ start }] = await sql<{ start: string }[]>`select y.start_date::text as start from academic_year y
      join application a on a.academic_year_id = y.id where a.student_name = ${names.joiner}`;
  const lc = await browser.newPage();
  await signIn(lc, "officer.lc@raiz.test");
  for (const n of [names.imran, names.saleh, names.layla, names.placed]) await approve(lc, n);
  await approve(lc, names.joiner, `${start.slice(0, 4)}-10-05`); // joins in October
  await lc.close();
  const rz = await browser.newPage();
  await signIn(rz, "officer@raiz.test");
  await approve(rz, names.rzg);
  await rz.close();

  // one student already in a division (the allocation itself is allocate.spec's)
  placedEnrolment = await enrolmentOf(names.placed);
  rzgEnrolment = await enrolmentOf(names.rzg);
  await sql`with d as (
      insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity)
      select institution_id, academic_year_id, program_id, grade_id, ${`F${RUN}`}, 25 from enrolment where id = ${placedEnrolment}
      returning id)
    update enrolment set division_id = (select id from d), status = 'enrolled' where id = ${placedEnrolment}`;

  const { data, error } = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
  await sql`insert into user_profile (user_id, full_name, role) values (${userId}, 'Example Fee Accountant', null)`;
  await sql`insert into staff_access (user_id, institution_id, role) select ${userId}, id, 'accountant' from institution where short_code = 'RLC'`;
});

test.afterAll(async () => {
  if (userId) {
    await sql`delete from staff_access where user_id = ${userId}`;
    await sql`delete from user_profile where user_id = ${userId}`;
    await admin.auth.admin.deleteUser(userId);
  }
  await sql.end();
});

for (const [size, viewport] of [
  ["desktop", { width: 1440, height: 900 }],
  ["375 px", { width: 375, height: 812 }],
] as const) {
  test(`the accountant finds a student by typing, and F2 shows the terms, lines and months (${size})`, async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await signInAccountant(page);
    // nobody here is overpaid: the box looks in every tab, whichever is open (the owner, 12 Dec 2026)
    await page.goto("/fee-collection?payment=overpaid");
    const tab = (label: RegExp) => page.getByRole("navigation", { name: "Payment" }).getByRole("link", { name: label });
    const suggestions = page.getByTestId("suggestions").getByRole("link");
    await page.getByLabel("Find a student").fill("muha");
    await expect(suggestions.filter({ hasText: RUN })).toHaveCount(3);
    await page.getByLabel("Find a student").fill("muham");
    await expect(suggestions.filter({ hasText: RUN })).toHaveCount(1);
    await expect(page.getByTestId("fee-students")).toContainText(names.imran);
    await expect(page.getByTestId("fee-students")).not.toContainText(names.saleh);
    await expect(tab(/^All/)).toHaveAttribute("aria-current", "page");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    // an empty box is back on the tab that was open; the full name finds its student too
    await page.getByLabel("Find a student").fill("");
    await expect(tab(/^Overpaid/)).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("fee-students")).not.toContainText(names.imran);
    await page.getByLabel("Find a student").fill(names.imran);
    await expect(page.getByTestId("fee-students")).toContainText(names.imran);
    await suggestions.filter({ hasText: RUN }).click();

    await expect(page).toHaveURL(/\/fee-collection\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: names.imran, level: 1 })).toBeVisible();
    // the breadcrumb is the way back to the list
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Fee accounts" }).click();
    await expect(page).toHaveURL(/\/fee-collection$/);
    await expect(page.getByRole("heading", { name: "Fee accounts", level: 1 })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("heading", { name: names.imran, level: 1 })).toBeVisible();
    for (const n of [1, 2, 3]) await expect(page.getByTestId(`term-${n}`)).toContainText(`Term ${n}`);
    await expect(page.getByTestId("year-box")).toContainText(/Pending now[\s\S]*Not yet due/);
    const tuition = page.getByTestId("fee-line").filter({ hasText: "Tuition fee" });
    await expect(tuition.locator("td")).toHaveCount(13); // particular, charged, ten months, year
    await expect(tuition.locator("td").nth(2)).not.toHaveText(""); // April is ticked for a student admitted today
    // a phone keeps the months back until they are asked for (ADR-064); a computer always shows them, without a box
    const month = tuition.locator("td").nth(2);
    const each = page.getByRole("checkbox", { name: "Show each month" });
    if (size === "desktop") await expect(each).toBeHidden();
    else {
      await expect(month).toBeHidden();
      await each.check();
      await expect(month).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await each.uncheck();
      await expect(month).toBeHidden();
      await each.check();
    }
    await expect(month).toBeVisible();
    await expect(page.getByTestId("discounts")).toBeVisible();
    await expect(page.getByTestId("payments")).toContainText("No payments yet.");
    await expect(page.getByTestId("activity")).toBeVisible();
    // roles change (7 Dec 2026, was 2 switches): the accountant only reads, so F2 has no lock switch and no Collect fee
    await expect(page.getByRole("switch")).toHaveCount(0);
    await expect(page.getByTestId("collect-fee")).toHaveCount(0);
    expect(await page.locator("main, body").first().innerText()).not.toMatch(/\bedit/i);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await ctx.close(); // no sign-out: at 375 px it sits behind the Menu button
  });
}

test("a mid-year joiner's F2: April to September blank on tuition, the one-time fees in Term 2", async ({ page }) => {
  await signInAccountant(page);
  await page.getByLabel("Find a student").fill(RUN); // matches the start of a name word: this run's students
  await page.getByTestId("suggestions").getByRole("link").filter({ hasText: names.joiner }).click();
  const tuition = page.getByTestId("fee-line").filter({ hasText: "Tuition fee" });
  const cells = tuition.locator("td");
  for (const month of [2, 3, 4, 5]) await expect(cells.nth(month)).toHaveText(""); // Apr, May, Jun, Sep
  await expect(cells.nth(6)).not.toHaveText(""); // October
  const transport = page.getByTestId("fee-line").filter({ hasText: "Transportation fee" });
  if (await transport.count())
    for (const month of [2, 3, 4, 5]) await expect(transport.locator("td").nth(month)).toHaveText("");
  await expect(page.getByTestId("fee-line").filter({ hasText: "One-time, Term 2" }).first()).toBeVisible();
  await expect(page.getByTestId("fee-line").filter({ hasText: "One-time, Term 1" })).toHaveCount(0);
  await expect(page.getByTestId("term-1")).toContainText("–"); // nothing to pay in Term 1
  await signOut(page);
});

test("Export downloads the list as filtered: CSV, Excel, and the call list as a PDF", async ({ page }) => {
  await signInAccountant(page);
  const file = async (format: "csv" | "xlsx" | "pdf") => {
    await openExport(page); // one button, a menu of the three files (ADR-041)
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("menuitem", { name: { csv: "CSV", xlsx: "Excel", pdf: "PDF" }[format] }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`fee-pending.${format}`);
    return readFile((await download.path())!);
  };
  const csv = (await file("csv")).toString();
  expect(csv).toMatch(/^\uFEFFStudent,Admission number,/); // the BOM makes Excel read UTF-8
  expect(csv).toContain(names.imran);
  expect(csv).not.toContain(names.rzg);
  const sheet = xlsxRows(await file("xlsx"));
  expect(sheet[0]!.slice(0, 2)).toEqual(["Student", "Admission number"]);
  expect(sheet.map((r) => r[0])).toContain(names.imran);
  expect(sheet.map((r) => r[0])).not.toContain(names.rzg);
  // the call list is printed from the Pending tab
  await page
    .getByRole("navigation", { name: "Payment" })
    .getByRole("link", { name: /^Pending/ })
    .click();
  await expect(page).toHaveURL(/payment=pending/);
  expect((await file("pdf")).subarray(0, 5).toString()).toBe("%PDF-");
  await signOut(page);
});

test("Month shows what is owed up to that month; a month clears the term and a term the month", async ({ page }) => {
  await signInAccountant(page);
  const list = page.getByTestId("fee-students");
  await expect(list.getByRole("columnheader", { name: "Pending" })).toBeVisible();
  await pick(page, "Term", "Term 2", /term=2/);
  await pick(page, "Month", "To Oct", /month=2027-10/);
  await expect(page).not.toHaveURL(/term=2/);
  await expect(list.getByRole("columnheader", { name: "Due to Oct" })).toBeVisible();
  await expect(list.getByRole("columnheader", { name: "Pending" })).toHaveCount(0);
  await expect(list).toContainText(names.imran);
  await expect(page.getByRole("combobox", { name: "Term", exact: true })).toHaveValue("");
  // the export follows the month
  await openExport(page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("menuitem", { name: "CSV" }).click(),
  ]);
  expect((await readFile((await download.path())!, "utf8")).split("\r\n")[0]).toMatch(/,Due to Oct$/);
  await pick(page, "Term", "Term 1", /term=1/);
  await expect(page).not.toHaveURL(/month=\d/);
  await expect(list.getByRole("columnheader", { name: "Pending" })).toBeVisible();
  await signOut(page);
});

test("the accountant sees the placed student too, and F2 of another institution's student is 404", async ({ page }) => {
  await signInAccountant(page);
  await expect(page.getByTestId("fee-students")).toContainText(names.placed);
  await expect(page.getByTestId("fee-students")).not.toContainText(names.rzg);
  expect((await page.goto(`/fee-collection/${rzgEnrolment}`))?.status()).toBe(404);
  expect((await page.goto(`/fee-collection/${crypto.randomUUID()}`))?.status()).toBe(404);
  expect((await page.goto("/fee-collection/not-an-id"))?.status()).toBe(404);
  expect((await page.goto(`/fee-collection/${placedEnrolment}`))?.status()).toBe(200);
  await signOut(page);
});

test("the accountant's F2 has no lock switch, no Collect fee, carry, refund or cancel; the collect page is 404; the payments log opens", async ({
  page,
}) => {
  await signInAccountant(page);
  expect((await page.goto(`/fee-collection/${placedEnrolment}`))?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: names.placed, level: 1 })).toBeVisible();
  await expect(page.getByRole("switch")).toHaveCount(0);
  for (const id of ["collect-fee", "carry-1", "carry-2", "refund-1", "refund-2", "cancel-receipt"])
    await expect(page.getByTestId(id), id).toHaveCount(0);
  expect((await page.goto(`/fee-collection/${placedEnrolment}/collect`))?.status()).toBe(404);
  expect((await page.goto("/fee-collection/payments"))?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Payments", level: 1 })).toBeVisible();
  await expect(page.getByTestId("payments-log")).toBeVisible();
  await signOut(page);
});

// roles change (7 Dec 2026): was "an officer sees an approved student with no division, not one placed in a division";
// the officer now sees every fee account in scope, a placed student's too, and may collect for it
test("an officer sees an approved student with no division and one placed in a division, and Collect fee on both", async ({
  page,
}) => {
  await signIn(page, "officer.lc@raiz.test");
  await page.goto("/fee-collection?payment=all");
  await expect(page.getByTestId("fee-students")).toContainText(names.imran);
  await expect(page.getByTestId("fee-students")).toContainText(names.placed);
  expect((await page.goto(`/fee-collection/${placedEnrolment}`))?.status()).toBe(200);
  await expect(page.getByTestId("collect-fee")).toBeVisible();
  await expect(page.getByRole("switch")).not.toHaveCount(0); // the officer has the lock switches
  expect((await page.goto(`/fee-collection/${placedEnrolment}/collect`))?.status()).toBe(200);
  await signOut(page);
});

test("what an earlier year still owes is a line on top, and opens on that year's Pending (Y11)", async ({ page }) => {
  const old = await owedBefore(sql, placedEnrolment, "RLC", 6800);
  try {
    await signInAccountant(page);
    const line = page.getByTestId("earlier-years").locator("> li"); // each holds a list of facts of its own
    await expect(line).toHaveCount(1);
    await expect(line).toContainText(`1 student still owes for ${old.year}`);
    await expect(line).toContainText("AED 6,800");
    await page.setViewportSize({ width: 375, height: 812 });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await line.getByRole("link", { name: "Open that year" }).click();
    await expect(page).toHaveURL(/year=\d{4}-\d{4}&payment=pending$/);
    const rows = page.getByTestId("fee-students").locator("tbody tr");
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText(names.placed);
    await expect(rows).toContainText("6,800");
    await expect(page.getByTestId("earlier-years")).toHaveCount(0); // no year before it owes anything
    await page.setViewportSize({ width: 1440, height: 900 }); // on a phone Sign out is behind Menu
    await signOut(page);
  } finally {
    await sql`delete from enrolment where id = ${old.id}`;
    await sql`delete from fee_plan_line where fee_plan_id = ${old.plan}`;
    await sql`delete from fee_plan where id = ${old.plan}`;
  }
});

test("switching institution drops the division picked under the old one, so the list is not left empty", async ({
  page,
}) => {
  const [{ divisionId, institutionId }] = await sql<{ divisionId: string; institutionId: string }[]>`
    select division_id as "divisionId", institution_id as "institutionId" from enrolment where id = ${placedEnrolment}`;
  await signIn(page, "admin@raiz.test");
  await page.goto(`/fee-collection?payment=all&institution=${institutionId}&division=${divisionId}`);
  await expect(page.getByTestId("fee-students")).toContainText(names.placed);
  await page.getByLabel("Institution").selectOption({ label: "Raiz Global" });
  await expect(page).toHaveURL(/institution=/);
  await expect(page).not.toHaveURL(/division=/);
  await expect(page.getByTestId("fee-students")).toContainText(names.rzg);
  await signOut(page);
});
