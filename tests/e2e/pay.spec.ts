import { createHmac, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { createServer, type Server } from "node:http";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import { clearNumbers, owedBefore, PASSWORD, RUN, signIn } from "./helpers";

// Stage 4 PR 6: a parent pays for two children online, and a payment link is paid without a login. Nomod is the small
// stand-in below: its page has a button that posts the signed webhook, as Nomod would.
const APP = "http://localhost:3100";
const RZG = "11111111-1111-4111-8111-111111111111";
const RLC = "22222222-2222-4222-8222-222222222222";
const PORT = Number(new URL(process.env.NOMOD_API_URL!).port);
const sql = postgres(process.env.DATABASE_URL!);
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
}).auth.admin;
const EMAIL = `pay-${RUN}@example.com`;
const PHONE = { width: 375, height: 812 };
const made = { families: [] as string[], enrolments: [] as string[], plans: [] as string[], students: [] as string[] };
const users: string[] = [];
let trn: string | null = null;

type Checkout = { id: string; reference_id: string; amount: string; success_url: string; cancelled_url: string };
const checkouts = new Map<string, Checkout & { status: string }>();
let nomod: Server;

/** The webhook, signed as Svix signs it. */
async function report(total: string, reference: string) {
  const body = JSON.stringify({
    event_id: `evt_${randomUUID()}`,
    type: "charge.completed",
    data: { id: `ch_${randomUUID()}`, reference_id: reference, status: "paid", total, fee: "8.584", currency: "AED" },
  });
  const id = `msg_${randomUUID()}`;
  const ts = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(process.env.NOMOD_WEBHOOK_SECRET_RLC!.slice(6), "base64");
  const signature = createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64");
  const res = await fetch(`${APP}/api/nomod/rlc`, {
    method: "POST",
    headers: { "svix-id": id, "svix-timestamp": ts, "svix-signature": `v1,${signature}` },
    body,
  });
  if (!res.ok) throw new Error(`the webhook answered ${res.status}`);
}

/** Back to the app as Nomod sends a payer, on the test's own address. */
const onApp = (url: string) => `${APP}${new URL(url).pathname}${new URL(url).search}`;

function standIn() {
  return createServer((req, res) => {
    let text = "";
    req.on("data", (c) => (text += c));
    req.on("end", async () => {
      const url = new URL(req.url!, `http://127.0.0.1:${PORT}`);
      const send = (status: number, body: string, type = "application/json") =>
        res.writeHead(status, { "content-type": type }).end(body);
      if (url.pathname === "/checkout" && req.method === "POST") {
        const id = randomUUID();
        checkouts.set(id, { ...(JSON.parse(text) as Checkout), id, status: "created" });
        return send(200, JSON.stringify({ id, url: `http://127.0.0.1:${PORT}/pay/${id}` }));
      }
      const c = checkouts.get(url.pathname.split("/")[2] ?? "");
      if (!c) return send(404, "{}");
      if (url.pathname.startsWith("/checkout/"))
        return send(200, JSON.stringify({ ...c, amount: Number(c.amount), currency: "AED", charges: [] }));
      const button = url.searchParams.get("press");
      if (button) {
        // "pay": the webhook arrives before the payer is back; "quiet": back with nothing said yet; "other": the
        // amount is not the one asked
        if (button === "pay") await report(c.amount.replace(/\.00$/, ".000"), c.reference_id);
        if (button === "other") await report("123.000", c.reference_id);
        res.writeHead(303, { location: onApp(button === "cancel" ? c.cancelled_url : c.success_url) });
        return res.end();
      }
      const buttons = [
        ["pay", "Pay"],
        ["quiet", "Pay, and say nothing yet"],
        ["other", "Pay another amount"],
        ["cancel", "Cancel"],
      ].map(([press, label]) => `<p><a href="/pay/${c.id}?press=${press}">${label}</a></p>`);
      return send(200, `<h1>Stand-in for Nomod: AED ${c.amount}</h1>${buttons.join("")}`, "text/html");
    });
  });
}

/** A child of a family of its own email, approved in this year with 9,000 of tuition. */
async function child(familyId: string, name: string, dob: string, at = RLC) {
  const [year] = await sql<{ id: string; start: string; term_months: number[] }[]>`
    select id, start_date::text as start, term_months from academic_year
    where institution_id = ${at} and current_date between start_date and end_date`;
  const [grade] = await sql<{ id: string; program_id: string }[]>`
    select id, program_id from grade where institution_id = ${at} and name in ('GRADE-3', 'KG-1')`;
  const [plan] = await sql<{ id: string }[]>`
    insert into fee_plan (institution_id, academic_year_id, grade_id, admission_type, frozen_at, months_from, term_months)
    values (${at}, ${year!.id}, ${grade!.id}, 'new', now(), ${year!.start}, ${year!.term_months}) returning id`;
  await sql`insert into fee_plan_line (fee_plan_id, kind, label, charge_basis, amount, standard_amount, sort_order)
    values (${plan!.id}, 'tuition', 'Tuition fee', 'termly', 9000, 9000, 0)`;
  const [student] = await sql<{ id: string }[]>`
    insert into student (family_id, admission_no, full_name, dob, gender, status)
    values (${familyId}, ${`PAY-${randomUUID().slice(0, 8).toUpperCase()}`}, ${name}, ${dob}, 'girl', 'active') returning id`;
  const [e] = await sql<{ id: string }[]>`
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status)
    values (${student!.id}, ${year!.id}, ${at}, ${grade!.program_id}, ${grade!.id}, 'new', ${year!.start}, ${plan!.id},
      'approved') returning id`;
  made.students.push(student!.id);
  made.plans.push(plan!.id);
  made.enrolments.push(e!.id);
  return e!.id;
}

async function family(email: string) {
  const [f] = await sql<{ id: string }[]>`insert into family (login_email) values (${email}) returning id`;
  await sql`insert into guardian (family_id, relation, full_name) values (${f!.id}, 'father', 'Imran Example')`;
  made.families.push(f!.id);
  return f!.id;
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const axeSource = createRequire(`${process.cwd()}/`).resolve("axe-core/axe.min.js");
async function violations(page: Page) {
  await page.addScriptTag({ path: axeSource });
  return page.evaluate(async () => {
    const axe = (
      window as unknown as {
        axe: {
          run: (c: Document, o: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }>;
        };
      }
    ).axe;
    const wcag = { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } };
    const r = await axe.run(document, wcag);
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  });
}
const sound = async (page: Page) => {
  // from the top: a link that a tap left under the fixed bar counts as a sliver beside the logo's link
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  expect(await violations(page)).toEqual([]);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
};

const phone = async (browser: Browser, who: string) =>
  (
    await browser.newContext({ viewport: PHONE, extraHTTPHeaders: { "x-forwarded-for": `e2e-pay-${RUN}-${who}` } })
  ).newPage();

test.beforeAll(async () => {
  nomod = standIn();
  await new Promise<void>((done) => nomod.listen(PORT, "127.0.0.1", done));
  [{ trn }] = await sql<{ trn: string | null }[]>`select trn from institution where id = ${RLC}`;
  await sql`update institution set trn = '100000000000003' where id = ${RLC}`; // fictional: a receipt needs one
});

test.afterAll(async () => {
  nomod.close();
  // money rows are insert-only by trigger
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const e = made.enrolments;
    const online = tx`select id from online_payment where family_id in ${tx(made.families)}
      or id in (select online_payment_id from online_payment_part where enrolment_id in ${tx(e)})
      or id in (select online_payment_id from payment where enrolment_id in ${tx(e)})`;
    const ids = (await online).map((r) => r.id as string);
    const pays = tx`select id from payment where enrolment_id in ${tx(e)}`;
    await tx`delete from book_line where entry_id in (select id from book_entry where payment_id in (${pays}))`;
    await tx`delete from book_item where payment_id in (${pays})`;
    await tx`delete from book_entry where payment_id in (${pays})`;
    await tx`delete from email_send where enrolment_id in ${tx(e)}`;
    await tx`delete from document_print where document_id in (select id from document where enrolment_id in ${tx(e)})`;
    await tx`delete from document where enrolment_id in ${tx(e)}`;
    await tx`delete from term_entry where enrolment_id in ${tx(e)}`;
    await tx`delete from payment where enrolment_id in ${tx(e)}`;
    await tx`delete from pay_link where enrolment_id in ${tx(e)}`;
    await tx`delete from nomod_event where institution_id = ${RLC}`;
    if (ids.length) {
      await tx`delete from online_payment_part where online_payment_id in ${tx(ids)}`;
      await tx`delete from online_payment where id in ${tx(ids)}`;
    }
    await tx`delete from enrolment where id in ${tx(e)}`;
    await tx`delete from fee_plan_line where fee_plan_id in ${tx(made.plans)}`;
    await tx`delete from fee_plan where id in ${tx(made.plans)}`;
    await tx`delete from student where id in ${tx(made.students)}`;
    await tx`delete from guardian where family_id in ${tx(made.families)}`;
    await tx`delete from family_login where family_id in ${tx(made.families)}`;
    await tx`delete from family where id in ${tx(made.families)}`;
    for (const u of users) await tx`delete from auth.users where id = ${u}`;
    await clearNumbers(tx, RLC);
    await tx`update institution set trn = ${trn} where id = ${RLC}`;
  });
  await sql.end();
});

/** A family's own sign-in, signed in on a phone. */
async function signedIn(browser: Browser, familyId: string, email: string) {
  const { data, error } = await admin.createUser({
    email: `family-${familyId}@parents.raiz.invalid`,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error) throw error;
  users.push(data.user.id);
  await sql`insert into family_login (family_id, user_id) values (${familyId}, ${data.user.id})`;
  const page = await phone(browser, email);
  await page.goto("/family/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/family$/);
  return page;
}

test("a parent pays for two children; a link is paid without a login; what cannot be placed is given to a student", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const familyId = await family(EMAIL);
  await child(familyId, `Aisha Pay ${RUN}`, "2017-01-01");
  await child(familyId, `Bilal Pay ${RUN}`, "2016-01-01");
  const parent = await signedIn(browser, familyId, EMAIL);
  await parent
    .getByRole("link", { name: "See the fees to pay" })
    .or(parent.getByRole("link", { name: "Pay now" }))
    .click();

  const choice = parent.getByTestId("pay-choice");
  await choice.getByText(/^Everything pending, AED/).click();
  const button = choice.getByRole("button", { name: /^Pay AED [\d,]+ now$/ });
  const amount = /AED ([\d,]+)/.exec((await button.textContent())!)![1]!;
  await sound(parent);
  await button.click();
  const ask = parent.getByTestId("pay-ask");
  await expect(ask.getByRole("heading", { level: 1 })).toHaveText(`Pay AED ${amount}`);
  await expect(ask.getByRole("listitem")).toHaveCount(2);
  await sound(parent);

  // cancelled on Nomod's page: back to Fees with a sentence, nothing taken
  await ask.getByRole("button", { name: "Continue to Nomod" }).click();
  await parent.getByRole("link", { name: "Cancel" }).click();
  await expect(parent.getByText("The payment was cancelled. Nothing was taken.")).toBeVisible();

  // paid: thank you, a receipt for each, and nothing left to pay
  await choice.getByText(/^Everything pending, AED/).click();
  await button.click();
  await ask.getByRole("button", { name: "Continue to Nomod" }).click();
  await parent.getByRole("link", { name: "Pay", exact: true }).click();
  const done = parent.getByTestId("pay-done");
  await expect(done.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await expect(done).toContainText(`We received AED ${amount}`);
  await expect(done.getByTestId("pay-receipts").getByRole("listitem")).toHaveCount(2);
  await sound(parent);
  const [download] = await Promise.all([
    parent.waitForEvent("download"),
    done
      .getByRole("link", { name: /^Download receipt / })
      .first()
      .click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^receipt-.+\.pdf$/);
  await done.getByRole("link", { name: "Back to Fees" }).click();
  await expect(parent.getByTestId("family-payments")).toContainText("Nomod");
  await expect(parent.getByTestId("pay-choice")).toHaveCount(0);

  // the payment link: copied on a fee account, opened with no login
  const other = await family(`link-${EMAIL}`);
  const layla = await child(other, `Layla Pay ${RUN}`, "2017-02-02");
  const officeContext = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const office = await officeContext.newPage();
  await signIn(office, "officer.lc@raiz.test");
  await office.goto(`/fee-collection/${layla}`);
  await office.getByRole("link", { name: "Payment link" }).click();
  const window = office.getByRole("dialog", { name: `Payment link for Layla Pay ${RUN}` });
  await window.getByText(/^Everything pending, AED/).click();
  await window.getByRole("button", { name: "Copy the link" }).click();
  const url = await window.getByTestId("pay-link").inputValue();
  await sound(office);
  const path = new URL(url).pathname;

  const payer = await phone(browser, "payer");
  await payer.goto(path);
  await expect(payer.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(payer.getByTestId("pay-ask")).toContainText("Layla");
  await expect(payer.getByTestId("pay-ask")).not.toContainText(`Layla Pay ${RUN}`); // the first name alone
  await sound(payer);
  await payer.getByRole("button", { name: "Continue to Nomod" }).click();
  await payer.getByRole("link", { name: "Pay, and say nothing yet" }).click();
  await expect(payer.getByTestId("pay-waiting")).toContainText("Please do not pay a second time.");
  await sound(payer);
  await payer.goto(`/pay/${"x".repeat(43)}`);
  await expect(payer.getByRole("heading", { name: "This link does not work" })).toBeVisible();

  // a different amount than asked: thank you without receipts, and the office decides
  await payer.goto(path);
  await payer.getByRole("button", { name: "Continue to Nomod" }).click();
  await payer.getByRole("link", { name: "Pay another amount" }).click();
  await expect(payer.getByTestId("pay-done")).toContainText("The school will confirm it.");
  await sound(payer);

  await office.goto("/fee-collection/payments");
  await office
    .getByRole("navigation", { name: "Payments" })
    .getByRole("link", { name: /Payments to match/ })
    .click();
  const list = office.getByTestId("to-match");
  await expect(list).toContainText("The amount paid is not the amount asked");
  await sound(office);
  await list.getByRole("link", { name: /^Decide the payment of AED 123/ }).click();
  const decide = office.getByRole("dialog", { name: /^AED 123, paid on / });
  await decide.getByLabel("Student").fill(`Layla Pay ${RUN}`);
  await decide.getByLabel(new RegExp(`^Layla Pay ${RUN}`)).check();
  await sound(office);
  await decide.getByRole("button", { name: "Save" }).click();
  await expect(list).toContainText("Nothing is waiting to be matched.");
  await office.getByRole("navigation", { name: "Payments" }).getByRole("link", { name: "All", exact: true }).click();
  await expect(office.getByTestId("payments-log")).toContainText("Payment link");
  await officeContext.close();
});

test("last year's fees stay under their own institution, with one button to pay them (Y11)", async ({ browser }) => {
  const email = `turn-${EMAIL}`;
  const familyId = await family(email);
  const reem = await child(familyId, `Reem Pay ${RUN}`, "2021-02-02", RZG);
  const old = await owedBefore(sql, reem, "RLC", 540);
  made.enrolments.push(old.id);
  made.plans.push(old.plan);
  const parent = await signedIn(browser, familyId, email);
  await parent.goto("/family/fees");

  const table = (at: string) => parent.getByRole("table", { name: `Fees at ${at}` });
  await expect(table("Raiz Learning Centre")).toContainText(`${old.year}, from last year`);
  await expect(table("Raiz Learning Centre").locator('td[data-label^="This month"]')).toHaveCount(0);
  await expect(table("Raiz Global").locator('td[data-label^="This month"]').first()).toBeVisible();
  await expect(table("Raiz Global")).not.toContainText("from last year");
  await sound(parent);

  const choice = parent.getByTestId("pay-choice"); // Raiz Global takes no payment online here
  await expect(choice.getByRole("radio")).toHaveCount(0);
  await choice.getByRole("button", { name: "Pay AED 540 now" }).click();
  const ask = parent.getByTestId("pay-ask");
  await expect(ask.getByRole("heading", { level: 1 })).toHaveText("Pay AED 540");
  await expect(ask.getByRole("listitem")).toContainText(old.year); // which year's terms they are
  await sound(parent);
});

test("a child who has left: the last debt paid closes the login, and the payer still hears it", async ({ browser }) => {
  const email = `left-${EMAIL}`;
  const familyId = await family(email);
  const gone = await child(familyId, `Omar Pay ${RUN}`, "2016-02-02");
  await sql`update enrolment set status = 'withdrawn', status_reason = 'Fictional move', status_effective_date = current_date - 1
    where id = ${gone}`;
  const parent = await signedIn(browser, familyId, email);

  await parent
    .getByRole("link", { name: /^Pay now/ })
    .first()
    .click();
  await parent
    .getByTestId("pay-choice")
    .getByRole("button", { name: /^Pay AED/ })
    .click();
  await parent.getByTestId("pay-ask").getByRole("button", { name: "Continue to Nomod" }).click();
  await parent.getByRole("link", { name: "Pay", exact: true }).click();
  const done = parent.getByTestId("pay-done");
  await expect(done.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await expect(done).toContainText("The receipts are also in your email.");
  await expect(parent.getByRole("link", { name: /Receipt|Back to Fees/ })).toHaveCount(0);
  expect(await violations(parent)).toEqual([]);
  expect(await overflow(parent)).toBeLessThanOrEqual(0);
  await parent.goto("/family");
  await expect(parent).toHaveURL(/\/family\/sign-in$/);
});
