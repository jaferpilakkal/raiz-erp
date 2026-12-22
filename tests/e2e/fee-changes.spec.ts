import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import { clearNumbers, fillForm, landed, PASSWORD, RUN, savePayment, sendForm, signIn, unlock } from "./helpers";

// M13 task 9: F2's fee lines behind the switch (the officer, after a payment too: roles change 7 Dec 2026) and screen 6
// closed after approval. Fictional students submitted through the public form with transport (Baniyas, 330 a month),
// which F2 shows read only and refuses when posted (stage 3, DR-68).
test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const sql = postgres(process.env.DATABASE_URL!);
const EMAIL = `changes-officer-${RUN}@example.com`;
const names = {
  accD: `Changes Amna ${RUN}`,
  accM: `Changes Bilal ${RUN}`,
  offD: `Changes Dalia ${RUN}`,
  offM: `Changes Emad ${RUN}`,
};
let userId = "";
let trn: string | null = null;
let rlc = "";

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const num = (s: string | null) => Number((s ?? "").replace(/[^\d]/g, ""));
const aed = (n: number) => n.toLocaleString("en-US");
const money = (n: number) => `AED ${aed(n)}`;

async function submitNamed(browser: Browser, name: string) {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `e2e-changes-${RUN}-${name}` } });
  const page = await ctx.newPage();
  await page.goto("/apply");
  await fillForm(page, name, "Raiz Learning Centre");
  await page.getByRole("group", { name: "Transportation required?" }).getByLabel("Yes").check();
  await sendForm(page);
  await expect(page.getByTestId("reference")).toBeVisible();
  await ctx.close();
}

async function approve(page: Page, name: string) {
  await page.goto(`/submissions?status=all&q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name, exact: true }).click();
  await page.getByRole("link", { name: "Fees", exact: true }).click();
  await page.getByRole("button", { name: "Confirm and continue" }).first().click();
  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+\/fees$/);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
}

const idsOf = async (name: string) =>
  (
    await sql<{ enrolment: string; app: string }[]>`select e.id as enrolment, a.id as app from enrolment e
      join application a on a.id = e.application_id where a.student_name = ${name}`
  )[0]!;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  for (const n of Object.values(names)) await submitNamed(browser, n);
  const lc = await browser.newPage();
  await signIn(lc, "officer.lc@raiz.test");
  for (const n of Object.values(names)) await approve(lc, n);
  await lc.close();

  [{ trn, id: rlc }] = await sql<
    { trn: string | null; id: string }[]
  >`select trn, id from institution where short_code = 'RLC'`;
  await sql`update institution set trn = '100000000000003' where id = ${rlc}`; // fictional, for the receipt

  const { data, error } = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
  await sql`insert into user_profile (user_id, full_name, role) values (${userId}, 'Example Changes Officer', null)`;
  await sql`insert into staff_access (user_id, institution_id, role) values (${userId}, ${rlc}, 'admission_officer')`;
});

test.afterAll(async () => {
  // money rows and notes are insert-only by trigger: this run's own go with triggers off
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const ids = (
      await tx`select e.id from enrolment e join application a on a.id = e.application_id
      where a.student_name in ${tx(Object.values(names))}`
    ).map((r) => r.id as string);
    if (ids.length) {
      const pays = tx`select id from payment where enrolment_id in ${tx(ids)}`;
      await tx`delete from document_print where document_id in (select id from document where payment_id in (${pays}))`;
      await tx`delete from document where payment_id in (${pays})`;
      await tx`delete from term_entry where enrolment_id in ${tx(ids)}`;
      await tx`delete from fee_change_note where enrolment_id in ${tx(ids)}`;
      await tx`delete from payment where enrolment_id in ${tx(ids)}`;
    }
    if (rlc) await clearNumbers(tx, rlc);
  });
  if (userId) {
    await sql`delete from staff_access where user_id = ${userId}`;
    await sql`delete from user_profile where user_id = ${userId}`;
    await admin.auth.admin.deleteUser(userId);
  }
  if (rlc) {
    await sql`update institution set trn = ${trn} where id = ${rlc}`;
  }
  await sql.end();
});

for (const [size, viewport, acc, off] of [
  ["desktop", { width: 1440, height: 900 }, names.accD, names.offD],
  ["375 px", { width: 375, height: 812 }, names.accM, names.offM],
] as const) {
  test(`after a payment: transport read only and refused; a month's figure with a reason, letter unchanged (${size})`, async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const { enrolment, app } = await idsOf(acc);
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await page.goto("/login");
    await page.fill('input[name="email"]', EMAIL);
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button:has-text("Sign in")');
    await expect(landed(page)).toBeVisible(); // the officer starts on the portal menu

    // a payment first: Term 1 by POS
    await page.goto(`/fee-collection/${enrolment}`);
    const term1 = num(await page.getByTestId("term-1").locator("p").nth(1).textContent());
    await page.goto(`/fee-collection/${enrolment}/collect`);
    await page.getByLabel("Amount (AED)").fill(String(term1));
    await page.getByRole("group", { name: "Payment method" }).getByText("POS", { exact: true }).click();
    await expect(page.getByRole("radio", { name: "POS" })).toBeChecked();
    await page.getByLabel("Reference").fill(`CHG-${RUN}`);
    await savePayment(page);
    await expect(page).toHaveURL(/\?receipt=/);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByTestId("payment")).toHaveCount(1);

    const term2 = num(await page.getByTestId("term-2").locator("p").nth(1).textContent());
    await unlock(page, "Fee lines and months");
    const lines = page.getByTestId("fee-lines");
    // transport is Transportation's: no box, no amount, no month figure, nothing under Add fee, and a link there
    const fee = lines.getByTestId("fee-line-open").filter({ hasText: "Transportation fee" });
    await expect(fee.locator("input")).toHaveCount(0);
    // on a phone the months scroll sideways and the fee's name stays in place
    await expect(fee.locator("td").first()).toBeInViewport({ ratio: 0.5 });
    await expect(page.getByRole("link", { name: "See transport" })).toHaveAttribute(
      "href",
      `/transport/students/${enrolment}`,
    );
    await page.getByRole("button", { name: "Add fee" }).click();
    await expect(lines.locator("option", { hasText: "Transportation fee" })).toHaveCount(0);
    await lines.getByRole("button", { name: "Do not add" }).click();

    // December's tuition 100 less
    const dec = page.getByLabel("Amount for Dec, Tuition fee");
    const usual = num(await dec.getAttribute("placeholder"));
    await dec.fill(String(usual - 100));
    await expect(page.getByTestId("open-term-2")).toContainText(aed(term2 - 100));
    await expect(page.getByTestId("open-term-2")).toContainText(`was ${aed(term2)}`);
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    // payments have started: a reason is asked for
    await lines.getByRole("button", { name: "Save" }).click();
    await expect(lines.getByRole("alert")).toBeVisible();
    await page.getByLabel(/^Reason/).fill("December discount agreed");

    // a transport row slipped into the post is refused with everything beside it
    const [bus] = await sql<{ id: string; mask: number }[]>`select l.id, l.month_mask as mask from fee_plan_line l
      join enrolment e on e.fee_plan_id = l.fee_plan_id where e.id = ${enrolment} and l.kind = 'transport'`;
    await page.route(`**/fee-collection/${enrolment}`, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const body = JSON.parse(route.request().postData()!);
      body[0].rows.push({ id: bus!.id, mask: 0 });
      await route.continue({ postData: JSON.stringify(body) });
    });
    await lines.getByRole("button", { name: "Save" }).click();
    await expect(lines.getByRole("alert")).toContainText("Please check the highlighted fields.");
    const [after] = await sql<{ mask: number }[]>`select month_mask as mask from fee_plan_line where id = ${bus!.id}`;
    expect(after!.mask).toBe(bus!.mask);
    await page.unroute(`**/fee-collection/${enrolment}`);

    await lines.getByRole("button", { name: "Save" }).click();
    await expect(lines.getByRole("button", { name: "Save" })).toHaveCount(0, { timeout: 30_000 }); // relocked: saved
    await expect(page.getByTestId("term-2").locator("p").nth(1)).toHaveText(money(term2 - 100));
    const change = page.getByRole("listitem").filter({ has: page.getByTestId("fee-note") });
    await expect(change).toContainText(/unlocked fee lines/i); // what was done, then its notes on lines of their own
    await expect(page.getByTestId("fee-note")).toContainText(`tuition fee December set to ${aed(usual - 100)}`);
    await expect(page.getByTestId("fee-note")).toContainText("reason: December discount agreed");
    await expect(page.getByTestId("fee-note")).toContainText(`Term 2 ${aed(term2)} → ${aed(term2 - 100)}`);
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    // the letter keeps its fees after the first payment: still version 1 (the officer's Letter tab)
    const lc = await browser.newContext({ viewport });
    const officer = await lc.newPage();
    await signIn(officer, "officer.lc@raiz.test");
    await officer.goto(`/applications/${app}/letter`);
    await expect(officer.getByTestId("letter-version")).toHaveText("v1");
    expect(await overflow(officer)).toBeLessThanOrEqual(0);
    await lc.close();
    await ctx.close();
  });

  test(`the officer adds a one-time fee; screen 6 is closed (${size})`, async ({ browser }) => {
    test.setTimeout(180_000);
    const { enrolment, app } = await idsOf(off);
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await signIn(page, "officer.lc@raiz.test");
    await page.goto(`/fee-collection/${enrolment}`);
    await unlock(page, "Fee lines and months");
    await page.getByRole("button", { name: "Add fee" }).click();
    await page.locator('input[name="add.label"]').fill("Museum visit");
    await page.locator('select[name="add.basis"]').selectOption("one_time");
    await page.locator('input[name="add.amount"]').fill("120");
    const lines = page.getByTestId("fee-lines");
    // by role: a label that wraps a select also holds its options, so an exact getByLabel never matches
    await lines.getByRole("combobox", { name: "Term", exact: true }).selectOption("3"); // its term (owner, 7 Dec 2026)
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await lines.getByRole("button", { name: "Save" }).click(); // no payment yet: no reason needed
    await expect(lines.getByRole("button", { name: "Save" })).toHaveCount(0, { timeout: 30_000 }); // relocked: saved
    await expect(page.getByTestId("fee-line").filter({ hasText: "Museum visit" })).toContainText("One-time, Term 3");
    await expect(page.getByTestId("fee-note")).toContainText("added museum visit (120)");
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    // screen 6 after approval: Fee account, no switch
    await page.goto(`/applications/${app}/fees`);
    await expect(
      page.getByText("This student is approved. Fees and discounts are kept in Fee collection."),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Fee account", exact: true })).toHaveAttribute(
      "href",
      `/fee-collection/${enrolment}`,
    );
    await expect(page.getByRole("switch")).toHaveCount(0);
    expect(await page.locator("main, body").first().innerText()).not.toMatch(/\bedit/i);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await ctx.close();
  });
}
