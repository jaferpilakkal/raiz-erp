import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import { clearNumbers, fillForm, landed, PASSWORD, RUN, savePayment, sendForm, signIn, signOut } from "./helpers";

// M12 task 9: Collect fee (F3), the receipt, F2's Payments, F1's states and the payments log (F6). Fictional students
// submitted through the public form and approved by the officer; the collecting officer is made straight in the database, and
// so is the institution's TRN (screen 10's field) for this run.
test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const sql = postgres(process.env.DATABASE_URL!);
const EMAIL = `collect-officer-${RUN}@example.com`;
const names = { acc: `Collect Amna ${RUN}`, off: `Collect Bilal ${RUN}`, placed: `Collect Farah ${RUN}` };
const noTrnName = `Collect Dana ${RUN}`; // Raiz Global, whose TRN this run clears
let rzgTrn: string | null = null;
let rzg = "";
let userId = "";
let trn: string | null = null;
let rlc = "";

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
// boxes in main that scroll sideways without a Tab stop, so a keyboard cannot scroll them (axe: scrollable-region-focusable)
const unreachable = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main *")]
      .filter(
        (e) =>
          /auto|scroll/.test(getComputedStyle(e).overflowX) &&
          e.scrollWidth > e.clientWidth &&
          e.getAttribute("tabindex") !== "0",
      )
      .map((e) => `${e.tagName} ${e.className} ${e.scrollWidth}>${e.clientWidth}`),
  );
const num = (s: string | null) => Number((s ?? "").replace(/[^\d]/g, ""));
const aed = (n: number) => `AED ${n.toLocaleString("en-US")}`;

/** The officer's start page is the portal menu (they review forms too); Fee collection is one tile away (roles change, 7 Dec 2026). */
async function signInOfficer(page: Page) {
  await page.goto("/login");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(landed(page)).toBeVisible();
  await page.goto("/fee-collection?payment=all");
}

async function submitNamed(browser: Browser, name: string) {
  await submitNamedAt(browser, name, "Raiz Learning Centre");
}

async function submitNamedAt(browser: Browser, name: string, institution: "Raiz Global" | "Raiz Learning Centre") {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `e2e-collect-${RUN}-${name}` } });
  const page = await ctx.newPage();
  await page.goto("/apply");
  await fillForm(page, name, institution);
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

const enrolmentOf = async (name: string) =>
  (
    await sql<{ id: string }[]>`select e.id from enrolment e join application a on a.id = e.application_id
      where a.student_name = ${name}`
  )[0]!.id;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  for (const n of Object.values(names)) await submitNamed(browser, n);
  await submitNamedAt(browser, noTrnName, "Raiz Global");
  const zg = await browser.newPage();
  await signIn(zg, "officer@raiz.test");
  await approve(zg, noTrnName);
  await zg.close();
  [{ trn: rzgTrn, id: rzg }] = await sql<
    { trn: string | null; id: string }[]
  >`select trn, id from institution where short_code = 'RZG'`;
  await sql`update institution set trn = null where id = ${rzg}`;
  const lc = await browser.newPage();
  await signIn(lc, "officer.lc@raiz.test");
  for (const n of Object.values(names)) await approve(lc, n);
  await lc.close();

  [{ trn, id: rlc }] = await sql<
    { trn: string | null; id: string }[]
  >`select trn, id from institution where short_code = 'RLC'`;
  await sql`update institution set trn = '100000000000003' where id = ${rlc}`; // fictional
  // one student already in a division (the allocation itself is allocate.spec's)
  const placed = await enrolmentOf(names.placed);
  await sql`with d as (
      insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity)
      select institution_id, academic_year_id, program_id, grade_id, ${`C${RUN}`}, 25 from enrolment where id = ${placed}
      returning id)
    update enrolment set division_id = (select id from d), status = 'enrolled' where id = ${placed}`;

  const { data, error } = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
  await sql`insert into user_profile (user_id, full_name, role) values (${userId}, 'Example Collect Officer', null)`;
  await sql`insert into staff_access (user_id, institution_id, role) values (${userId}, ${rlc}, 'admission_officer')`;
});

test.afterAll(async () => {
  // money rows are insert-only by trigger: this run's own go with triggers off (this run's students only)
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
      await tx`delete from payment where enrolment_id in ${tx(ids)}`;
    }
    if (rlc) await clearNumbers(tx, rlc);
  });
  if (userId) {
    await sql`delete from staff_access where user_id = ${userId}`;
    await sql`delete from user_profile where user_id = ${userId}`;
    await admin.auth.admin.deleteUser(userId);
  }
  if (rzg) await sql`update institution set trn = ${rzgTrn} where id = ${rzg}`;
  if (rlc) {
    await sql`update institution set trn = ${trn} where id = ${rlc}`;
  }
  await sql.end();
});

for (const [size, viewport, who] of [
  ["desktop", { width: 1440, height: 900 }, names.acc],
  ["375 px", { width: 375, height: 812 }, names.off],
] as const) {
  // a different student per size: each pays its own Term 1
  test(`the officer collects Term 1 by POS: split, receipt, F2, F1 and the log (${size})`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await signInOfficer(page);
    await page.getByLabel("Find a student").fill(RUN); // matches the start of a name word: this run's students
    await page.getByTestId("suggestions").getByRole("link").filter({ hasText: who }).click();
    await expect(page.getByRole("heading", { name: who, level: 1 })).toBeVisible();

    const term1 = page.getByTestId("term-1");
    const total = num(await term1.locator("p").nth(1).textContent());
    expect(total).toBeGreaterThan(0);
    await page.getByTestId("collect-fee").click();
    await expect(page.getByRole("heading", { name: who, level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save payment" })).toBeVisible();
    await expect(page.getByLabel("Amount (AED)")).toHaveValue(""); // nothing is filled on arrival
    await expect(page.getByRole("group", { name: "Payment method" })).toHaveAttribute("aria-required", "true");
    await expect(page.getByRole("button", { name: /^Save payment$/ })).toBeVisible();
    await page.getByLabel("Amount (AED)").fill(String(total));
    await expect(page.getByRole("button", { name: `Save payment \u00b7 ${aed(total)}` })).toBeVisible();
    await page.getByRole("group", { name: "Payment method" }).getByText("POS", { exact: true }).click();
    await expect(page.getByRole("radio", { name: "POS" })).toBeChecked();
    await page.getByLabel("Reference").fill(`POS-${RUN}`);
    await expect(page.getByTestId("share-1")).toHaveText(aed(total));
    await expect(page.getByTestId("share-2")).toHaveText("AED 0");
    await expect(page.getByTestId("this-payment")).toContainText("clears it");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await savePayment(page);

    // the dialog shows the receipt
    await expect(page).toHaveURL(/\?receipt=/);
    await expect(page.getByRole("dialog", { name: "Payment saved" })).toBeVisible();
    await expect(page.getByTestId("receipt-no").locator("xpath=..")).toContainText(aed(total));
    await expect(page.getByRole("link", { name: "Print receipt" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Next student" })).toHaveAttribute("href", "/fee-collection");
    const no = (await page.getByTestId("receipt-no").textContent())!.trim();
    expect(no).toMatch(/^RLC-T[1-3]-\d{4}-\d{4}$/);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const href = await page.getByRole("link", { name: "Download" }).getAttribute("href");
    const pdf = await page.request.get(href!);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toContain("application/pdf");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page).toHaveURL(/\/fee-collection\/[0-9a-f-]{36}$/);

    // F2: Term 1 paid, the payment row, the activity
    await expect(term1.locator("dd").first()).toHaveText(aed(total));
    await expect(term1).not.toContainText("Unpaid");
    await expect(page.getByTestId("payment")).toContainText(no);
    await expect(page.getByTestId("payment")).toContainText(`POS-${RUN}`);
    await expect(page.getByTestId("payments")).toContainText("Paid this year");
    await expect(page.getByTestId("activity")).toContainText(no);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expect.poll(() => unreachable(page)).toEqual([]);

    // F1: Term 1 is paid on the student's row, due or not (Q23 A)
    await page.goto(`/fee-collection?payment=all&q=${encodeURIComponent(who)}`);
    const row = page.getByTestId("fee-students").locator("tr", { hasText: who });
    await expect(row).toContainText("Paid"); // case-sensitive: not "Unpaid" or "Part paid"
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    await page.goto("/fee-collection/payments");
    await expect(page.getByTestId("payments-log")).toContainText(no);
    await expect(page.getByTestId("payments-log")).toContainText(who);
    await expect(page.getByTestId("payments-totals")).toContainText("POS");
    await expect(page.getByTestId("payments-totals")).toContainText("Net");
    if (size === "desktop") {
      await expect(page.getByTestId("payments-log").getByRole("columnheader", { name: "Method" })).toBeVisible();
      // production's widest number (13b.1): the table still fits its box at 1440, Taken by in view
      const fits = await page.getByTestId("payments-log").evaluate((box) => {
        const cell = box.querySelector("tbody tr td:nth-child(2) span");
        if (cell) cell.textContent = "RZG-CN-2027-0001";
        return box.scrollWidth <= box.clientWidth;
      });
      expect(fits).toBe(true);
      // 13d.2: the name and "Adm. no. · Grade" share one Student cell; with a long name and the page's scrollbar
      // the table still fits, every row is one height, Taken by is whole. Headless Chromium draws no scrollbar, so
      // the page is narrowed by one (15 px): the live check's 1,129 px box
      const log = page.getByTestId("payments-log");
      await expect(log.getByRole("columnheader", { name: "Adm. no." })).toHaveCount(0);
      await expect(log.getByRole("columnheader", { name: "Grade, div." })).toHaveCount(0);
      await expect(log.locator("tbody tr").first().locator("td").nth(2)).toContainText(who);
      await page.setViewportSize({ width: 1440 - 15, height: 900 });
      const m = await log.evaluate((box) => {
        const first = box.querySelector("tbody tr td:nth-child(3) a") as HTMLElement;
        first.textContent = "Abdulrahman Mohammed Al Mansoori"; // a long fictional name, 32 characters
        // 13e.7: and a long staff name in Taken by (fictional)
        const taker = box.querySelector("tbody tr td:last-child") as HTMLElement;
        (taker.querySelector("[title]") ?? taker).textContent = "Example Collect Officer Al Mazrouei";
        const table = box.querySelector("table")!;
        const scrollBox = table.parentElement!;
        const heights = [...box.querySelectorAll("tbody tr")].map((r) => Math.round(r.getBoundingClientRect().height));
        const by = [...box.querySelectorAll("tbody tr")].map((r) => r.querySelector("td:last-child") as HTMLElement);
        return {
          table: table.scrollWidth,
          box: scrollBox.clientWidth,
          heights,
          cut: by.some(
            (c) => c.scrollWidth > c.clientWidth || c.getBoundingClientRect().right > box.getBoundingClientRect().right,
          ),
        };
      });
      expect(m.table).toBeLessThanOrEqual(m.box);
      expect(new Set(m.heights).size).toBe(1);
      expect(m.cut).toBe(false);
      // 13e.7: a name in the log opens the student's fees (F2)
      await page.reload();
      await log.getByRole("link", { name: who, exact: true }).first().click();
      await expect(page).toHaveURL(new RegExp(`/fee-collection/${await enrolmentOf(who)}$`));
      await page.goto("/fee-collection/payments");
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expect.poll(() => unreachable(page)).toEqual([]);
    // and a box that fits takes none
    const strayStops = () =>
      page.evaluate(
        () =>
          [...document.querySelectorAll("main div[tabindex='0']")].filter((e) => e.scrollWidth <= e.clientWidth).length,
      );
    await expect.poll(strayStops).toBe(0);
    await ctx.close();
  });
}

test("Collect fee opens with no method chosen and refuses to save until one is picked", async ({ page }) => {
  const id = await enrolmentOf(names.acc);
  await signIn(page, "officer.lc@raiz.test");
  await page.goto(`/fee-collection/${id}/collect`);
  await expect(page.getByRole("button", { name: "Save payment" })).toBeVisible();
  await expect(page.locator("main")).toContainText("Raiz Learning Centre"); // whose money it is
  const method = page.getByRole("group", { name: "Payment method" });
  await expect(method.getByRole("radio", { checked: true })).toHaveCount(0);
  await page.getByLabel("Amount (AED)").fill("100");
  await page.getByRole("button", { name: "Save payment" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Choose a payment method" })).toContainText(
    "Choose a payment method",
  );
  await expect(page).not.toHaveURL(/\?receipt=/);
  await page.goto(`/fee-collection/${id}`);
  await expect(page.getByTestId("payment")).toHaveCount(1); // nothing saved
  await signOut(page);
});

test("Collect fee offers the figures: a click fills the amount and the split follows typing", async ({ page }) => {
  const id = await enrolmentOf(names.acc);
  await signIn(page, "officer.lc@raiz.test");
  await page.goto(`/fee-collection/${id}/collect`);
  const amount = page.getByLabel("Amount (AED)");
  await expect(amount).toHaveValue(""); // one click must not take money: nothing on arrival
  const figures = page.getByTestId("amount-figures");
  const year = figures.getByRole("button", { name: /^Year balance AED / });
  const balance = num(await year.textContent());
  expect(balance).toBeGreaterThan(0);
  const pending = figures.getByRole("button", { name: /^Pending now AED / });
  if (await pending.count()) {
    const due = num(await pending.textContent());
    await pending.click();
    await expect(amount).toHaveValue(String(due));
    await expect(page.getByTestId("this-payment")).toContainText(aed(due));
  }
  await year.click();
  await expect(amount).toHaveValue(String(balance));
  await expect(page.getByTestId("this-payment")).toContainText(aed(balance));
  await amount.fill("100"); // typing over it: the split follows
  await expect(page.getByTestId("this-payment")).toContainText("AED 100");
  await expect(page.getByTestId("this-payment")).not.toContainText(aed(balance));
  await expect(page.getByRole("button", { name: `Save payment \u00b7 AED 100` })).toBeVisible();
  await signOut(page);
});

test("the officer collects for a student without a division; the dashboard counts it in today's collection", async ({
  page,
}) => {
  const id = await enrolmentOf(names.acc);
  await signIn(page, "officer.lc@raiz.test");
  await page.goto("/dashboard/fees");
  // Fee collection's dashboard: the fee cards, for whoever reads fees (the owner, 8 Dec 2026)
  const today = page.getByTestId("today-collection");
  const pending = page.getByTestId("pending-now");
  const digits = async (text: Promise<string>) => Number((await text).replace(/\D/g, ""));
  const received = () => digits(today.locator("[data-value]").innerText());
  const receipts = () => digits(today.getByTestId("figure-note").innerText());
  const [before, n] = [await received(), await receipts()];
  await expect(pending.locator("[data-value]")).toHaveText(/^AED [\d,]+$/);
  await expect(pending.getByTestId("figure-note")).toHaveText(/^\d+ students?$/);
  expect((await page.goto(`/fee-collection/${id}`))?.status()).toBe(200);
  await page.getByTestId("collect-fee").click();
  await page.getByLabel("Amount (AED)").fill("100");
  await page.getByRole("group", { name: "Payment method" }).getByText("Cash", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "Cash" })).toBeChecked();
  await savePayment(page);
  await expect(page.getByTestId("receipt-no")).toContainText(/^RLC-T\d-\d{4}-\d{4}$/);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByTestId("payment")).toHaveCount(2);

  // today's collection has the AED 100 and its receipt, under its method; the cards link to the log and the list
  await page.goto("/dashboard/fees");
  expect(await received()).toBe(before + 100);
  expect(await receipts()).toBe(n + 1);
  await expect(today.getByRole("term").filter({ hasText: "Cash" })).toBeVisible();
  await expect(today.getByRole("link", { name: "Today in the payments log" })).toHaveAttribute(
    "href",
    "/fee-collection/payments",
  );
  await expect(pending.getByRole("link", { name: "Call list: students with fees pending" })).toHaveAttribute(
    "href",
    "/fee-collection?payment=pending",
  );
  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await expect(today).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await pending.getByRole("link", { name: "Call list: students with fees pending" }).click();
  await expect(page).toHaveURL(/\/fee-collection\?payment=pending$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Fee accounts");
  await signOut(page);
});

test("the officer collects for a student already allocated to a division", async ({ page }) => {
  const id = await enrolmentOf(names.placed);
  await signIn(page, "officer.lc@raiz.test");
  expect((await page.goto(`/fee-collection/${id}`))?.status()).toBe(200);
  await page.getByTestId("collect-fee").click();
  await page.getByLabel("Amount (AED)").fill("100");
  await page.getByRole("group", { name: "Payment method" }).getByText("Cash", { exact: true }).click();
  await savePayment(page);
  await expect(page.getByTestId("receipt-no")).toContainText(/^RLC-T\d-\d{4}-\d{4}$/);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByTestId("payment")).toHaveCount(1);
  await signOut(page);
});

test("an amount above Pending asks before saving; above the year's balance is refused without asking (P2.5)", async ({
  page,
}) => {
  const id = await enrolmentOf(names.placed);
  await signIn(page, "officer.lc@raiz.test");
  const open = async () => {
    await page.goto(`/fee-collection/${id}/collect`);
    await page.getByRole("group", { name: "Payment method" }).getByText("Cash", { exact: true }).click();
    await expect(page.getByRole("radio", { name: "Cash" })).toBeChecked();
  };
  const amount = page.getByLabel("Amount (AED)");
  const save = page.getByRole("button", { name: /^Save payment/ });
  const ask = page.getByRole("alertdialog");
  await open();
  const balance = num(await page.getByRole("button", { name: /^Year balance AED / }).textContent());

  // A failed submit keeps the method, and correcting the value clears the refusal.
  await amount.fill("99999999");
  await save.click();
  await expect(page.getByText("That is too large", { exact: true })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Cash" })).toBeChecked();
  await amount.fill("100");
  await expect(page.getByText("That is too large", { exact: true })).toHaveCount(0);
  const reference = page.getByLabel("Reference");
  await reference.fill("R".repeat(101));
  await expect(page.getByText("Use at most 100 characters for the reference")).toBeVisible();
  await reference.fill("");
  await expect(page.getByText("Use at most 100 characters for the reference")).toHaveCount(0);

  // above the year's balance: refused as before, with no question
  await amount.fill(String(balance + 1));
  await save.click();
  await expect(page.getByText("That is more than the balance left for this year.").first()).toBeVisible();
  await expect(ask).toHaveCount(0);
  await expect(page).not.toHaveURL(/\?receipt=/);

  // at or below Pending there is nothing to ask (only when something is due on the day the suite runs)
  if (num(await page.getByTestId("pending-now").textContent()) > 0) {
    await amount.fill("10");
    await save.click();
    await expect(page).toHaveURL(/\?receipt=/);
    await open();
  }

  // above Pending and within the balance: it asks, saying where the rest goes
  const pending = num(await page.getByTestId("pending-now").textContent());
  // nothing due yet: the first term that still owes is not asked about (Q32 B), so go 50 past it
  const term = page.getByRole("button", { name: /^Term \d AED / });
  const within = pending > 0 ? pending : num((await term.textContent())!.replace(/^Term \d/, ""));
  const pay = within + 50;
  if (pay <= num(await page.getByRole("button", { name: /^Year balance AED / }).textContent())) {
    const before = (await sql`select 1 from payment where enrolment_id = ${id}`).length;
    await amount.fill(String(pay));
    await save.click();
    await expect(ask).toContainText(
      pending > 0 ? `${aed(pay)} is more than the ${aed(pending)} due now.` : "Nothing is due now.",
    );
    await expect(page.getByTestId("ahead")).toContainText(/AED 50 goes ahead to Term [123]\./);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    // Change amount: back on the amount, nothing saved
    await ask.getByRole("button", { name: "Change amount" }).click();
    await expect(ask).toHaveCount(0);
    await expect(amount).toBeFocused();
    await expect(page).not.toHaveURL(/\?receipt=/);
    expect((await sql`select 1 from payment where enrolment_id = ${id}`).length).toBe(before);
    // Save payment in the question saves it once
    await save.click();
    await ask.getByRole("button", { name: "Save payment" }).click();
    await expect(page).toHaveURL(/\?receipt=/);
    await expect(page.getByTestId("receipt-no")).toContainText(/^RLC-T\d-\d{4}-\d{4}$/);
    expect((await sql`select 1 from payment where enrolment_id = ${id}`).length).toBe(before + 1);
    await page.getByRole("button", { name: "Close", exact: true }).click(); // the receipt box holds the page behind it
  }
  await signOut(page);
});

test("without the institution's TRN Save payment is refused; only the super admin gets the link to Masters", async ({
  page,
}) => {
  const id = await enrolmentOf(noTrnName);
  const refusal = () =>
    page.getByRole("alert").filter({ hasText: "Add the institution's TRN in Masters before taking payments." });
  const refuse = async () => {
    await page.goto(`/fee-collection/${id}/collect`);
    await page.getByLabel("Amount (AED)").fill("100");
    await page.getByRole("group", { name: "Payment method" }).getByText("Cash", { exact: true }).click();
    await savePayment(page);
    await expect(refusal()).toBeVisible();
  };
  await signIn(page, "officer@raiz.test");
  await refuse();
  await expect(page.getByRole("link", { name: "Open Masters" })).toHaveCount(0);
  await signOut(page);
  await signIn(page, "admin@raiz.test");
  await refuse();
  await expect(refusal().getByRole("link", { name: "Open Masters" })).toHaveAttribute("href", "/masters");
  await signOut(page);
  expect((await sql`select 1 from payment where enrolment_id = ${id}`).length).toBe(0);
});
