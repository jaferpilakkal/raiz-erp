import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import postgres from "postgres";
import {
  clearNumbers,
  fillForm,
  landed,
  openPortal,
  PASSWORD,
  RUN,
  savePayment,
  sendForm,
  signIn,
  unlock,
} from "./helpers";

// M14 task 9: money back on F2 and F6. Fictional students with transport (Baniyas, 330 a month) submitted through the
// public form and approved by the officer. Each is paid Terms 1 and 2 by the officer; then the transport coordinator
// skips December: Term 2 is overpaid by 330. Then the officer carries it, or an admin (the institution's,
// or the super admin) refunds it; a student with one payment has the receipt cancelled (roles change, 7 Dec 2026).
// The owner's changes of 8 Dec 2026: the officer asks for a refund, and the accountant declines or approves it.
test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const sql = postgres(process.env.DATABASE_URL!);
const EMAIL = `moneyback-officer-${RUN}@example.com`;
const ACCOUNTANT = `moneyback-accountant-${RUN}@example.com`;
const names = {
  carryD: `Moneyback Amna ${RUN}`,
  carryM: `Moneyback Bilal ${RUN}`,
  refundD: `Moneyback Dalia ${RUN}`,
  refundM: `Moneyback Emad ${RUN}`,
  cancelD: `Moneyback Farah ${RUN}`,
  cancelM: `Moneyback Hamza ${RUN}`,
  askD: `Moneyback Jana ${RUN}`,
  askM: `Moneyback Karim ${RUN}`,
};
let userId = "";
let accountantId = "";
let trn: string | null = null;
let rlc = "";

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const num = (s: string | null) => Number((s ?? "").replace(/[^\d]/g, ""));

async function submitNamed(browser: Browser, name: string) {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `e2e-moneyback-${RUN}-${name}` } });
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

const enrolmentOf = async (name: string) =>
  (
    await sql<{ id: string }[]>`select e.id from enrolment e join application a on a.id = e.application_id
      where a.student_name = ${name}`
  )[0]!.id;

async function officer(browser: Browser, viewport: { width: number; height: number }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(landed(page)).toBeVisible(); // the officer starts on the portal menu
  return { ctx, page };
}

/** The accountant of Raiz Learning Centre, who starts on the portal menu: Fee collection, Accounts, My page. */
async function accountant(browser: Browser, viewport: { width: number; height: number }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.fill('input[name="email"]', ACCOUNTANT);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(page).toHaveURL(/\/portals$/);
  return { ctx, page };
}

async function adminPage(
  browser: Browser,
  viewport: { width: number; height: number },
  email = "admin@raiz.test", // the super admin; "admin.lc@raiz.test" is Raiz Learning Centre's institution admin
) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  await signIn(page, email);
  return { ctx, page };
}

/** Collects one term's whole amount by POS, from the term's own figure on F2. */
async function payTerm(page: Page, enrolment: string, term: 1 | 2) {
  await page.goto(`/fee-collection/${enrolment}`);
  const total = num(await page.getByTestId(`term-${term}`).locator("p").nth(1).textContent());
  await page.goto(`/fee-collection/${enrolment}/collect`);
  await page.getByLabel("Amount (AED)").fill(String(total));
  await page.getByRole("group", { name: "Payment method" }).getByText("POS", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "POS" })).toBeChecked();
  await page.getByLabel("Reference").fill(`MB-${RUN}-${term}`);
  await savePayment(page);
  await expect(page).toHaveURL(/\?receipt=/);
  const no = (await page.getByTestId("receipt-no").textContent())!.trim();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  return no;
}

/** Terms 1 and 2 paid, then the transport coordinator skips December (stage 3, DR-68): Term 2 is overpaid by 330. */
async function overpay(browser: Browser, viewport: { width: number; height: number }, enrolment: string) {
  const { ctx, page } = await officer(browser, viewport);
  await payTerm(page, enrolment, 1);
  await payTerm(page, enrolment, 2);
  const bus = await browser.newContext();
  const coordinator = await bus.newPage();
  await signIn(coordinator, "transport.lc@raiz.test");
  await coordinator.goto(`/transport/students/${enrolment}`);
  await unlock(coordinator, "Months");
  const months = coordinator.getByTestId("transport-months");
  await months.getByRole("checkbox", { name: "Dec" }).uncheck();
  await months.getByLabel("Reason").fill("family away in December");
  await months.getByRole("button", { name: "Save" }).click();
  await expect(months.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await bus.close();
  await page.goto(`/fee-collection/${enrolment}`);
  await expect(page.getByTestId("overpaid-2")).toContainText("Overpaid AED 330 in Term 2");
  return { ctx, page };
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(520_000);
  for (const n of Object.values(names)) await submitNamed(browser, n);
  const lc = await browser.newPage();
  await signIn(lc, "officer.lc@raiz.test");
  for (const n of Object.values(names)) await approve(lc, n);
  await lc.close();

  [{ trn, id: rlc }] = await sql<
    { trn: string | null; id: string }[]
  >`select trn, id from institution where short_code = 'RLC'`;
  await sql`update institution set trn = '100000000000003' where id = ${rlc}`; // fictional, for the receipt
  // the carrying student (desktop) is already in a division: the officer carries for an allocated student too
  const placed = await enrolmentOf(names.carryD);
  await sql`with d as (
      insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity)
      select institution_id, academic_year_id, program_id, grade_id, ${`B${RUN}`}, 25 from enrolment where id = ${placed}
      returning id)
    update enrolment set division_id = (select id from d), status = 'enrolled' where id = ${placed}`;

  const { data, error } = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true });
  expect(error).toBeNull();
  userId = data.user!.id;
  await sql`insert into user_profile (user_id, full_name, role) values (${userId}, 'Example Moneyback Officer', null)`;
  await sql`insert into staff_access (user_id, institution_id, role) values (${userId}, ${rlc}, 'admission_officer')`;
  const acc = await admin.auth.admin.createUser({ email: ACCOUNTANT, password: PASSWORD, email_confirm: true });
  expect(acc.error).toBeNull();
  accountantId = acc.data.user!.id;
  await sql`insert into user_profile (user_id, full_name, role) values (${accountantId}, 'Example Moneyback Accountant', null)`;
  await sql`insert into staff_access (user_id, institution_id, role) values (${accountantId}, ${rlc}, 'accountant')`;
});

test.afterAll(async () => {
  // money rows are insert-only by trigger: this run's own go with triggers off
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const ids = (
      await tx`select e.id from enrolment e join application a on a.id = e.application_id
      where a.student_name in ${tx(Object.values(names))}`
    ).map((r) => r.id as string);
    if (ids.length) {
      const pays = tx`select id from payment where enrolment_id in ${tx(ids)}`;
      await tx`delete from document_print where document_id in (select id from document where enrolment_id in ${tx(ids)})`;
      await tx`delete from document where enrolment_id in ${tx(ids)} or payment_id in (${pays})`;
      await tx`delete from term_entry where enrolment_id in ${tx(ids)}`;
      await tx`delete from refund_request where enrolment_id in ${tx(ids)}`;
      await tx`delete from refund where enrolment_id in ${tx(ids)}`;
      await tx`delete from fee_change_note where enrolment_id in ${tx(ids)}`;
      await tx`delete from payment where enrolment_id in ${tx(ids)}`;
    }
    if (rlc) await clearNumbers(tx, rlc);
  });
  for (const id of [userId, accountantId].filter(Boolean)) {
    await sql`delete from staff_access where user_id = ${id}`;
    await sql`delete from user_profile where user_id = ${id}`;
    await admin.auth.admin.deleteUser(id);
  }
  if (rlc) {
    await sql`update institution set trn = ${trn} where id = ${rlc}`;
  }
  await sql.end();
});

const closeAll = async (...c: BrowserContext[]) => {
  for (const x of c) await x.close();
};

for (const [size, viewport, carry, refund, cancel, refunder, who, asks] of [
  [
    "desktop",
    { width: 1440, height: 900 },
    names.carryD,
    names.refundD,
    names.cancelD,
    "admin.lc@raiz.test",
    "institution admin",
    names.askD,
  ],
  [
    "375 px",
    { width: 375, height: 812 },
    names.carryM,
    names.refundM,
    names.cancelM,
    "admin@raiz.test",
    "super admin",
    names.askM,
  ],
] as const) {
  test(`the officer carries the overpaid to Term 3 and sees it in both terms; Print term statement (${size})`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const enrolment = await enrolmentOf(carry);
    const { ctx, page } = await overpay(browser, viewport, enrolment);
    const t3 = num(await page.getByTestId("term-3").locator("dd").first().textContent());
    await expect(page.getByTestId("refund-2")).toHaveCount(0); // refunds are the admins'

    // one figure for what is left this year (13c.1): F2 names the overpaid, F3 says what its Year balance includes
    const year = page.getByTestId("year-box");
    await expect(year).toContainText("Overpaid, not carried");
    await expect(page.getByTestId("year-overpaid")).toHaveText("AED 330");
    const dueNow = num(await year.locator("[data-value]").textContent());
    const toCome = num(await page.getByTestId("year-to-come").textContent());
    await page.getByTestId("collect-fee").click();
    await expect(page.getByRole("button", { name: "Save payment" })).toBeVisible();
    await expect(page.getByTestId("year-includes-overpaid")).toContainText(
      "Includes AED 330 overpaid in Term 2, not yet carried",
    );
    const balance = num(await page.getByText("Year balance").locator("xpath=following-sibling::dd").textContent());
    expect(dueNow + toCome - 330).toBe(balance);
    await page.getByTestId("year-includes-overpaid").getByRole("link").click();
    await expect(page.getByTestId("overpaid-2")).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    await page.getByTestId("carry-2").click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Carry AED 330 from Term 2 to Term 3?");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await confirm.getByRole("button", { name: "Carry", exact: true }).click();
    await expect(page.getByTestId("overpaid-2")).toHaveCount(0);
    await expect(page.getByTestId("carry-row")).toHaveCount(2);
    await expect(page.getByTestId("payments")).toContainText("Carried to Term 3");
    await expect(page.getByTestId("payments")).toContainText("Carried from Term 2");
    await expect(page.getByTestId("payments")).toContainText("−330");
    await expect(page.getByTestId("payments")).toContainText("+330");
    expect(num(await page.getByTestId("term-3").locator("dd").first().textContent())).toBe(t3 + 330);
    await expect(page.getByTestId("term-2")).not.toContainText("Overpaid");
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    await page.getByTestId("print-statement").click();
    await expect(page).toHaveURL(new RegExp(`/fee-collection/${enrolment}/statement\\?term=\\d$`));
    await expect(page.getByRole("heading", { name: "Term statement", level: 1 })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await closeAll(ctx);
  });

  test(`the ${who} refunds the overpaid and opens the refund letter (${size})`, async ({ browser }) => {
    test.setTimeout(240_000);
    const enrolment = await enrolmentOf(refund);
    const a = await overpay(browser, viewport, enrolment);
    await closeAll(a.ctx);
    const { ctx, page } = await adminPage(browser, viewport, refunder);
    // Fee collection's dashboard says what "Collected this year" leaves out
    await page.goto("/dashboard/fees");
    await expect(page.getByTestId("collected-overpaid")).toHaveText(/^Not counting AED [\d,]+ overpaid$/);
    await page.goto(`/fee-collection/${enrolment}`);
    await page.getByTestId("refund-2").click();
    await page.getByRole("dialog").getByRole("link", { name: "Cancel" }).click(); // beside Record refund: closes the box
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByTestId("refund-2").click();
    await expect(page.getByLabel("Amount (AED)")).toHaveValue("330");
    await page
      .getByRole("group", { name: "Refund method" })
      .getByRole("radio", { name: /transfer/i })
      .check();
    await page.getByLabel("Reference").fill(`RF-${RUN}`);
    // refused by the server: what was typed stays, and the refusal goes at the next change
    await page.getByLabel("Reason").fill("  ");
    await page.getByRole("button", { name: "Record refund" }).click();
    const refusal = page.getByRole("dialog").getByRole("alert");
    await expect(refusal).toBeVisible();
    await expect(page.getByLabel("Reference")).toHaveValue(`RF-${RUN}`);
    await page.getByLabel("Reason").fill("family left in December");
    await expect(refusal).toHaveCount(0);
    // above the overpaid: an inline error, and the form does not submit while it stands
    const amount = page.getByLabel("Amount (AED)");
    await amount.fill("331");
    await expect(page.getByText("At most AED 330, the overpaid amount.")).toBeVisible();
    expect(await amount.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
    await page.getByRole("button", { name: "Record refund" }).click();
    await expect(page).toHaveURL(/[?&]refund=2/);
    await expect(page.getByTestId("refund-row")).toHaveCount(0);
    // corrected: the error and the block clear
    await amount.fill("330");
    await expect(page.getByText("At most AED 330, the overpaid amount.")).toHaveCount(0);
    expect(await amount.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(true);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Record refund" }).click();
    await expect(page).toHaveURL(new RegExp(`/fee-collection/${enrolment}$`));
    const row = page.getByTestId("refund-row");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Refund, Term 2");
    await expect(row).toContainText("−330");
    await expect(page.getByTestId("overpaid-2")).toHaveCount(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    for (const link of ["Refund letter", "Credit note"]) {
      const href = await row.getByRole("link", { name: link }).getAttribute("href");
      const res = await page.request.get(href!);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toContain("application/pdf");
    }
    await page.goto("/fee-collection/payments");
    await expect(page.getByTestId("payments-log")).toContainText(refund);
    await expect(page.getByTestId("payments-log")).toContainText("−330");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await closeAll(ctx);
  });

  test(`the super admin cancels a receipt: struck through on F2 and F6, its PDF responds (${size})`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const enrolment = await enrolmentOf(cancel);
    const a = await officer(browser, viewport);
    const no = await payTerm(a.page, enrolment, 1);
    await expect(a.page.getByTestId("cancel-receipt")).toHaveCount(0); // cancelling is the admins', not the officer's
    await a.page.goto(`/fee-collection/${enrolment}`);
    await a.page.getByTestId("payment").getByRole("link", { name: no }).click();
    await expect(a.page.getByRole("dialog", { name: "Receipt" })).toBeVisible();
    await expect(a.page.getByTestId("cancel-receipt")).toHaveCount(0); // not in the receipt dialog either
    await closeAll(a.ctx);

    const { ctx, page } = await adminPage(browser, viewport);
    await page.goto(`/fee-collection/${enrolment}`);
    await expect(page.getByTestId("payment").getByRole("link", { name: "Cancel" })).toHaveCount(0); // no Cancel on the row
    await page.getByTestId("payment").getByRole("link", { name: no }).click(); // the receipt dialog holds it
    await expect(page.getByRole("dialog", { name: "Receipt" })).toBeVisible();
    await page.getByTestId("cancel-receipt").click();
    await expect(page.getByTestId("cancel-facts")).toContainText(cancel);
    await page.getByLabel("Reason").fill("keyed against the wrong student");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Cancel receipt" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/fee-collection/${enrolment}$`));
    await expect(page.getByTestId("payment").locator("s").first()).toContainText(no);
    await expect(page.getByTestId("cancelled-note")).toContainText("keyed against the wrong student");
    await expect(page.getByTestId("cancel-receipt")).toHaveCount(0);
    await page.getByTestId("payment").locator("s").first().hover(); // the reason is the struck number's tooltip
    await expect(page.getByRole("tooltip")).toContainText("keyed against the wrong student");
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    const pdf = await page.request.get(
      (await page.getByTestId("payment").getByRole("link", { name: "PDF" }).getAttribute("href"))!,
    );
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toContain("application/pdf");

    await page.goto("/fee-collection/payments");
    const log = page.getByTestId("payments-log");
    await expect(
      log
        .locator("tr")
        .filter({ has: page.locator("[data-cancelled]") })
        .filter({ hasText: no })
        .first(),
    ).toBeVisible(); // the receipt's own row, muted
    await expect(log).toContainText("Cancelled");
    await expect(log).toContainText("keyed against the wrong student");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await closeAll(ctx);
  });

  test(`the officer asks for refunds; the accountant declines, approves, and declines one before it is carried (${size})`, async ({
    browser,
  }) => {
    test.setTimeout(300_000);
    const enrolment = await enrolmentOf(asks);
    const f2 = `/fee-collection/${enrolment}`;
    const { ctx, page } = await overpay(browser, viewport, enrolment);
    const ask = async (reason: string, overpaid = "330", amount?: string) => {
      await page.getByTestId("request-refund-2").click();
      const box = page.getByRole("dialog");
      await expect(box.getByLabel("Amount (AED)")).toHaveValue(overpaid);
      if (amount) await box.getByLabel("Amount (AED)").fill(amount);
      await expect(box.getByLabel("Reference")).toHaveCount(0); // how it is paid back is the approver's to say
      await box.getByLabel("Reason").fill(reason);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await box.getByRole("button", { name: "Request refund" }).click();
      await expect(page).toHaveURL(new RegExp(`${f2}$`));
      await expect(page.getByTestId("request-state-2")).toContainText("Refund requested · waiting");
      await expect(page.getByTestId("carry-2")).toHaveCount(0);
      await expect(page.getByTestId("request-refund-2")).toHaveCount(0); // one waiting request for a term
    };
    await ask("family left in December");

    await expect(page.getByTestId("refund-2")).toHaveCount(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect((await page.goto("/fee-collection/refund-requests"))?.status()).toBe(404); // the approvers' page

    // the accountant: the tile and the sidebar count what waits, the same number; F2 offers Refund and points at the request
    const a = await accountant(browser, viewport);
    const tile = a.page
      .getByTestId("portal-tile")
      .filter({ hasText: /^Fee collection/ })
      .getByTestId("tile-count");
    await expect(tile).toContainText(/^[1-9]/);
    const onTile = (await tile.textContent())!;
    await openPortal(a.page, "Fee collection");
    const menu = a.page.getByRole("button", { name: "Menu" });
    if (await menu.isVisible()) await menu.click();
    const link = a.page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Refund requests/ });
    await expect(link.getByTestId("nav-count")).toHaveText(onTile);
    await a.page.goto(f2);
    await expect(a.page.getByTestId("refund-2")).toBeVisible(); // the accountant refunds (the owner, 8 Dec 2026)
    for (const id of ["carry-2", "request-refund-2", "collect-fee", "cancel-receipt"])
      await expect(a.page.getByTestId(id), id).toHaveCount(0);
    await a.page.getByTestId("request-state-2").getByRole("link", { name: "Open refund requests" }).click();
    await expect(a.page.getByRole("heading", { name: "Refund requests", level: 1 })).toBeVisible();
    const row = a.page.getByTestId("refund-request").filter({ hasText: asks });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Term 2");
    await expect(row).toContainText("330");
    await expect(row).toContainText("family left in December");
    expect(await overflow(a.page)).toBeLessThanOrEqual(0);

    // declined with a reason: the officer reads it and may ask again
    await row.getByTestId("decline-request").click();
    await expect(a.page.getByTestId("request-facts")).toContainText("AED 330");
    await a.page.getByLabel("Reason").fill("carry it to Term 3 instead");
    expect(await overflow(a.page)).toBeLessThanOrEqual(0);
    await a.page.getByRole("button", { name: "Decline", exact: true }).click();
    await expect(a.page).toHaveURL(/\/fee-collection\/refund-requests$/);
    await expect(row).toContainText("Declined");
    await expect(row).toContainText("carry it to Term 3 instead");
    await expect(row.getByTestId("approve-request")).toHaveCount(0);
    await page.goto(f2);
    await expect(page.getByTestId("request-state-2")).toHaveText("Declined: carry it to Term 3 instead");
    await expect(page.getByTestId("refund-row")).toHaveCount(0); // nothing was paid back
    await expect(page.getByTestId("carry-2")).toBeVisible();
    await ask("the family has left the country", "330", "100"); // a part of it

    // approved with how it was paid back: the refund and its credit note, the request closed
    await a.page.goto("/fee-collection/refund-requests");
    const waiting = row.filter({ hasText: "the family has left the country" });
    await waiting.getByTestId("approve-request").click();
    const box = a.page.getByRole("dialog");
    await expect(a.page.getByTestId("request-facts")).toContainText("the family has left the country");
    await expect(box.getByLabel("Amount (AED)")).toHaveCount(0); // the amount is the request's
    await box.getByRole("radio", { name: /transfer/i }).check();
    await box.getByLabel("Reference").fill(`RQ-${RUN}`);
    expect(await overflow(a.page)).toBeLessThanOrEqual(0);
    await box.getByRole("button", { name: "Approve and record refund" }).click();
    await expect(a.page).toHaveURL(/\/fee-collection\/refund-requests$/);
    await expect(waiting).toContainText("Approved");
    await expect(waiting).toContainText(/Credit note \S+/);
    await expect(row).toHaveCount(2); // the declined one stays in the list
    expect(await overflow(a.page)).toBeLessThanOrEqual(0);
    await a.page.goto(f2);
    const paid = a.page.getByTestId("refund-row");
    await expect(paid).toHaveCount(1);
    await expect(paid).toContainText("−100");
    await expect(a.page.getByTestId("overpaid-2")).toContainText("Overpaid AED 230 in Term 2");
    const letter = await a.page.request.get(
      (await paid.getByRole("link", { name: "Refund letter" }).getAttribute("href"))!,
    );
    expect(letter.status()).toBe(200);
    expect(letter.headers()["content-type"]).toContain("application/pdf");
    await page.goto(f2);
    await expect(page.getByTestId("refund-row")).toHaveCount(1);
    await expect(page.getByTestId("request-state-2")).toHaveCount(0);

    // the rest is asked for: a page opened before that still offers Carry, and is refused while the request waits
    const before = await ctx.newPage();
    await before.goto(f2);
    await ask("the rest as well", "230");
    const carryRest = async (on: Page) => {
      await on.getByTestId("carry-2").click();
      const confirm = on.getByRole("alertdialog");
      await expect(confirm).toContainText("Carry AED 230 from Term 2 to Term 3?");
      await confirm.getByRole("button", { name: "Carry", exact: true }).click();
    };
    await carryRest(before);
    await expect(before.getByTestId("request-state-2")).toContainText("Refund requested · waiting");
    await expect(before.getByTestId("carry-2")).toHaveCount(0);
    await expect(before.getByTestId("overpaid-2")).toContainText("Overpaid AED 230 in Term 2"); // nothing was carried
    await before.close();

    // the accountant declines it; the officer reads why, and only then carries
    await a.page.goto("/fee-collection/refund-requests");
    await row.filter({ hasText: "the rest as well" }).getByTestId("decline-request").click();
    await a.page.getByLabel("Reason").fill("carry the rest instead");
    await a.page.getByRole("button", { name: "Decline", exact: true }).click();
    await expect(a.page).toHaveURL(/\/fee-collection\/refund-requests$/);
    await expect(row).toHaveCount(3);
    await page.goto(f2);
    await expect(page.getByTestId("request-state-2")).toHaveText("Declined: carry the rest instead");
    await expect(page.getByTestId("refund-row")).toHaveCount(1); // only the part approved was paid back
    await carryRest(page);
    await expect(page.getByTestId("overpaid-2")).toHaveCount(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    // F2's Activity shows the latest five, then "Show full activity" loads the rest (the owner, 8 Dec 2026)
    const entries = page.getByTestId("activity").locator("ol > li");
    await expect(entries).toHaveCount(5);
    await expect(page.getByTestId("activity")).not.toContainText("Approved"); // the oldest is behind the link
    await page.getByTestId("activity").getByRole("link", { name: "Show full activity" }).click();
    await expect(page).toHaveURL(/activity=all$/);
    await expect(page.getByTestId("activity")).toContainText("Approved");
    expect(await entries.count()).toBeGreaterThan(5);
    await expect(page.getByRole("link", { name: "Show full activity" })).toHaveCount(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await closeAll(ctx, a.ctx);
  });
}
