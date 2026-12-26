import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import { clearNumbers, fillForm, RUN, savePayment, sendForm, signIn, signOut } from "./helpers";

// The owner's changes of 8 Dec 2026, PR 5 (plan changes-8dec task 21): the parents' mails, read back from the local
// mail catcher (Mailpit, the Supabase CLI's own; `playwright.config.ts` points the app at it). Two fictional students of
// Raiz Learning Centre, each with the form's required Email ID (the address written to, with the mother's: Q33); the
// second's is cleared after approval, as a student with no address on file.
test.describe.configure({ mode: "serial" });

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:44324";
const sql = postgres(process.env.DATABASE_URL!);
const PARENT = `parent-${RUN}@example.com`;
const names = { noor: `Mail Noor ${RUN}`, omar: `Mail Omar ${RUN}` };
let trn: string | null = null;
let rlc = "";

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 375, height: 812 };

type Mail = { ID: string; Subject: string; Attachments: number; To: { Address: string }[] };
/** The parent's mails with this subject, once the catcher holds `count` of them. */
async function mails(subject: string, count = 1): Promise<Mail[]> {
  let found: Mail[] = [];
  await expect
    .poll(
      async () => {
        const res = await fetch(`${MAILPIT}/api/v1/messages?limit=500`);
        const { messages } = (await res.json()) as { messages: Mail[] };
        found = messages.filter((m) => m.Subject === subject && m.To.some((t) => t.Address === PARENT));
        return found.length;
      },
      { timeout: 30_000 },
    )
    .toBe(count);
  return found;
}
const textOf = async (id: string) =>
  ((await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Text: string }).Text;

async function submit(browser: Browser, name: string, email?: string) {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `e2e-mail-${RUN}-${name}` } });
  const page = await ctx.newPage();
  await page.goto("/apply");
  await fillForm(page, name, "Raiz Learning Centre");
  if (email) await page.getByLabel("Email ID").first().fill(email);
  await sendForm(page);
  await expect(page.getByTestId("reference")).toBeVisible();
  await ctx.close();
}

/** Confirms and approves from the list; the page is left on the form's Fees tab. */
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
  [{ trn, id: rlc }] = await sql<
    { trn: string | null; id: string }[]
  >`select trn, id from institution where short_code = 'RLC'`;
  await sql`update institution set trn = '100000000000003' where id = ${rlc}`; // fictional
  await submit(browser, names.noor, PARENT);
  await submit(browser, names.omar);
});

test.afterAll(async () => {
  // mail and money rows are insert-only by trigger: this run's own go with triggers off
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const forms = (await tx`select id from application where student_name in ${tx(Object.values(names))}`).map(
      (r) => r.id as string,
    );
    const ids = forms.length
      ? (await tx`select id from enrolment where application_id in ${tx(forms)}`).map((r) => r.id as string)
      : [];
    if (forms.length) await tx`delete from email_send where application_id in ${tx(forms)}`;
    if (ids.length) {
      const pays = tx`select id from payment where enrolment_id in ${tx(ids)}`;
      await tx`delete from email_send where enrolment_id in ${tx(ids)}`;
      await tx`delete from document_print where document_id in (select id from document where payment_id in (${pays}))`;
      await tx`delete from document where payment_id in (${pays})`;
      await tx`delete from term_entry where enrolment_id in ${tx(ids)}`;
      await tx`delete from payment where enrolment_id in ${tx(ids)}`;
    }
    if (rlc) await clearNumbers(tx, rlc);
  });
  if (rlc) {
    await sql`update institution set trn = ${trn} where id = ${rlc}`;
  }
  await sql.end();
});

test("the form is acknowledged, approval sends the letter, and the Letter tab sends it again", async ({ page }) => {
  test.setTimeout(180_000);
  // the form's own mail carries its reference, not the name a stranger could type
  const [form] = await sql`select reference from application where student_name = ${names.noor}`;
  const [received] = await mails(`Admission form received · ${form!.reference}`);
  expect(received!.Attachments).toBe(0);
  expect(await textOf(received!.ID)).toContain("Raiz Learning Centre");

  await page.setViewportSize(DESKTOP);
  await signIn(page, "officer.lc@raiz.test");
  await approve(page, names.noor);
  const [letter] = await mails(`${names.noor} is admitted to Raiz Learning Centre`);
  expect(letter!.Attachments).toBe(1);

  await page.getByRole("link", { name: "Letter", exact: true }).click();
  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+\/letter$/);
  const box = page.getByTestId("letter-email");
  // the row is written once the mail server has answered: reload until the line says so
  await expect(async () => {
    await page.reload();
    await expect(box.getByTestId("email-state")).toContainText(`Emailed to ${PARENT} at`, { timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await box.getByRole("button", { name: "Send to parents" }).click();
  await expect(page.getByText(`Emailed to ${PARENT}.`)).toBeVisible();
  await mails(`${names.noor} is admitted to Raiz Learning Centre`, 2);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize(PHONE);
  await expect(box.getByTestId("email-state")).toBeVisible();
  await expect(box.getByRole("button", { name: "Send to parents" })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // no address on file (the form's Email ID is required, so it is cleared here by hand): the tab says so and offers
  // nothing to send
  await page.setViewportSize(DESKTOP);
  await approve(page, names.omar);
  await sql`update family set login_email = null
    where id = (select s.family_id from student s join enrolment e on e.student_id = s.id where e.id = ${await enrolmentOf(names.omar)})`;
  await page.getByRole("link", { name: "Letter", exact: true }).click();
  await expect(page.getByTestId("letter-email").getByTestId("email-state")).toHaveText("No email on file");
  await expect(page.getByRole("button", { name: "Send to parents" })).toHaveCount(0);
  await signOut(page);
});

test("a payment's receipt goes to the parents; Send again sends it once more", async ({ page }) => {
  test.setTimeout(180_000);
  const id = await enrolmentOf(names.noor);
  await page.setViewportSize(DESKTOP);
  await signIn(page, "officer.lc@raiz.test");
  await page.goto(`/fee-collection/${id}/collect`);
  await page.getByLabel("Amount (AED)").fill("100");
  await page.getByRole("group", { name: "Payment method" }).getByText("Cash", { exact: true }).click();
  await savePayment(page);
  await expect(page.getByRole("dialog", { name: "Payment saved" })).toBeVisible();
  const no = (await page.getByTestId("receipt-no").textContent())!.trim();
  // straight after the save the mail is on its way ("Emailing to …"), or already out
  await expect(page.getByTestId("receipt-email").getByTestId("email-state")).toContainText(PARENT);
  const [mail] = await mails(`Receipt ${no} · ${names.noor}`);
  expect(mail!.Attachments).toBe(1);
  expect(await textOf(mail!.ID)).toContain(no);
  // the open dialog learns what became of the mail by itself, and then offers Send again
  const saved = page.getByTestId("receipt-email");
  await expect(saved.getByTestId("email-state")).toContainText(`Emailed to ${PARENT} at`, { timeout: 20_000 });
  await expect(saved.getByRole("button", { name: "Send again" })).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  // opened again from the payment's row: what became of the mail, and Send again
  const open = async () => {
    await page.goto(`/fee-collection/${id}`);
    await page.getByTestId("payment").getByRole("link", { name: no }).click();
    await expect(page.getByRole("dialog", { name: "Receipt" })).toBeVisible();
  };
  const box = page.getByTestId("receipt-email");
  await expect(async () => {
    await open();
    await expect(box.getByTestId("email-state")).toContainText(`Emailed to ${PARENT} at`, { timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await box.getByRole("button", { name: "Send again" }).click();
  await expect(page.getByText(`Emailed to ${PARENT}.`)).toBeVisible();
  await mails(`Receipt ${no} · ${names.noor}`, 2);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize(PHONE);
  await open();
  await expect(box.getByTestId("email-state")).toContainText(`Emailed to ${PARENT} at`);
  await expect(box.getByRole("button", { name: "Send again" })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // the student with no address: the receipt says so, and nothing is offered
  await page.setViewportSize(DESKTOP);
  await page.goto(`/fee-collection/${await enrolmentOf(names.omar)}/collect`);
  await page.getByLabel("Amount (AED)").fill("100");
  await page.getByRole("group", { name: "Payment method" }).getByText("Cash", { exact: true }).click();
  await savePayment(page);
  await expect(page.getByTestId("receipt-email").getByTestId("email-state")).toHaveText("No email on file");
  await expect(page.getByRole("button", { name: "Send again" })).toHaveCount(0);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await signOut(page);
});

for (const [size, viewport] of [
  ["desktop", DESKTOP],
  ["375 px", PHONE],
] as const) {
  test(`Send fee reminder on the Pending tab mails the ticked student what is due (${size})`, async ({ page }) => {
    test.setTimeout(120_000);
    const subject = `Fee reminder · ${names.noor}`;
    const before = size === "desktop" ? 0 : 1;
    await page.setViewportSize(DESKTOP);
    await signIn(page, "officer.lc@raiz.test");
    await page.setViewportSize(viewport);
    // to April: owed whatever the day the suite runs (before the year starts no term is due yet)
    await page.goto("/fee-collection?payment=pending&month=2027-04");
    const list = page.getByTestId("fee-students");
    // a phone names the figure in the row itself, where there are no column headings (ADR-062)
    await expect(
      size === "desktop"
        ? list.getByRole("columnheader", { name: "Due to Apr" })
        : list.locator('td[data-label^="Due to Apr"]').first(),
    ).toBeVisible();
    // a student without an address cannot be ticked
    await expect(list.getByRole("checkbox", { name: `Select ${names.omar}` })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Send fee reminder" })).toBeHidden(); // nothing ticked yet
    await list.getByRole("checkbox", { name: `Select ${names.noor}` }).check();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Send fee reminder" }).click();
    await expect(page.getByText("Sending a reminder for 1 student.")).toBeVisible();
    const [mail] = await mails(subject, before + 1);
    expect(mail!.Attachments).toBe(0);
    const text = await textOf(mail!.ID);
    expect(text).toMatch(new RegExp(`AED [\\d,]+ is due for ${names.noor}`));
    expect(text).toContain("up to Apr");
    await page.setViewportSize(DESKTOP);
    await signOut(page);
  });
}

test("a search on the Pending tab also finds who owes nothing, and only a student on the tab can be ticked", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize(DESKTOP);
  await signIn(page, "officer.lc@raiz.test");
  const list = page.getByTestId("fee-students");
  const omar = list.getByRole("row").filter({ hasText: names.omar });
  // he pays what is due to April, so he leaves the tab; the other still owes
  await page.goto("/fee-collection?payment=pending&month=2027-04");
  const owed = (await omar.getByRole("cell").last().innerText()).replace(/\D/g, "");
  await page.goto(`/fee-collection/${await enrolmentOf(names.omar)}/collect`);
  await page.getByLabel("Amount (AED)").fill(owed);
  await page.getByRole("group", { name: "Payment method" }).getByText("Cash", { exact: true }).click();
  await savePayment(page);
  await expect(page.getByRole("dialog", { name: "Payment saved" })).toBeVisible();

  await page.goto("/fee-collection?payment=pending&month=2027-04");
  await expect(list.getByRole("checkbox", { name: `Select ${names.noor}` })).toBeEnabled();
  await expect(omar).toHaveCount(0);
  await page.getByLabel("Find a student").fill("mail");
  await expect(list.getByRole("checkbox", { name: `Select ${names.omar}` })).toBeDisabled();
  await expect(omar).toContainText("Not on the Pending tab");
  await expect(list.getByRole("checkbox", { name: `Select ${names.noor}` })).toBeEnabled();
  await signOut(page);
});
