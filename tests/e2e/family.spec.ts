import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";
import { clearNumbers, fillForm, landed, PASSWORD, RUN, savePayment, sendForm, signIn } from "./helpers";

// Stage 4, tasks 2.1 to 2.3 (ADR-059): the invitation with the admission letter, the password, sign in, forgot password,
// and two logins with one email. Against the local stack's Auth and mail catcher.
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:44324";
const RLC = "22222222-2222-4222-8222-222222222222";
const sql = postgres(process.env.DATABASE_URL!);
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
}).auth.admin;
// one person: the parent on the form, and a member of staff with a login of her own
const EMAIL = `both-${RUN}@example.com`;
const STUDENT = `Family Noor ${RUN}`;
const FIRST = "First-pass-12345";
const SECOND = "Second-pass-12345";
const PHONE = { width: 375, height: 812 };
const CIRCULAR = `Sports day ${RUN}`;
let staffId = "";
let trn: string | null = null; // Raiz Learning Centre's own, put back after the run

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const axeSource = createRequire(`${process.cwd()}/`).resolve("axe-core/axe.min.js");
async function violations(page: Page, part = "html") {
  await page.addScriptTag({ path: axeSource });
  return page.evaluate(async (part) => {
    const axe = (
      window as unknown as {
        axe: {
          run: (c: Element, o: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }>;
        };
      }
    ).axe;
    const wcag = { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } };
    const r = await axe.run(document.querySelector(part)!, wcag);
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  }, part);
}

/** The address in the newest mail to the parent with this subject; the mail points at the site, the test at its own. */
async function linkIn(subject: string) {
  let id = "";
  await expect
    .poll(
      async () => {
        const res = await fetch(`${MAILPIT}/api/v1/messages?limit=500`);
        const { messages } = (await res.json()) as {
          messages: { ID: string; Subject: string; To: { Address: string }[] }[];
        };
        id = messages.find((m) => m.Subject === subject && m.To.some((t) => t.Address === EMAIL))?.ID ?? "";
        return id;
      },
      { timeout: 30_000 },
    )
    .not.toBe("");
  const { Text } = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Text: string };
  const url = new URL(/https?:\/\/\S+\/family\/choose-password\?token=\S+/.exec(Text)![0]);
  return url.pathname + url.search;
}

const phone = async (browser: Browser, who: string) =>
  (
    await browser.newContext({ viewport: PHONE, extraHTTPHeaders: { "x-forwarded-for": `e2e-family-${RUN}-${who}` } })
  ).newPage();

async function familySignIn(page: Page, password: string) {
  await page.goto("/family/sign-in");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function choose(page: Page, password: string) {
  await page.getByLabel("Password", { exact: false }).first().fill(password);
  await page.getByLabel("Password again").fill(password);
  await page.getByRole("button", { name: "Save and open Raiz" }).click();
}

test.beforeAll(async () => {
  [{ trn }] = await sql<{ trn: string | null }[]>`select trn from institution where id = ${RLC}`;
  await sql`update institution set trn = '100000000000003' where id = ${RLC}`; // fictional: a receipt needs one
  const { data, error } = await admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true });
  if (error) throw error;
  staffId = data.user.id;
  await sql`insert into user_profile (user_id, full_name) values (${staffId}, ${`Family Staff ${RUN}`})`;
  await sql`insert into staff_access (user_id, institution_id, role) values (${staffId}, ${RLC}, 'admission_officer')`;
});

test.afterAll(async () => {
  // this run's logins go; the mail log is insert-only by trigger
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const ids = (
      await tx`select e.id from enrolment e join application a on a.id = e.application_id
        where a.student_name = ${STUDENT}`
    ).map((r) => r.id as string);
    if (ids.length) {
      const pays = tx`select id from payment where enrolment_id in ${tx(ids)}`;
      await tx`delete from document_print where document_id in (select id from document where payment_id in (${pays}))`;
      await tx`delete from document where payment_id in (${pays})`;
      await tx`delete from student_remark where enrolment_id in ${tx(ids)}`;
      await tx`delete from leave_request where enrolment_id in ${tx(ids)}`;
      await tx`delete from transport_request where enrolment_id in ${tx(ids)}`;
      await tx`delete from term_entry where enrolment_id in ${tx(ids)}`;
      await tx`delete from payment where enrolment_id in ${tx(ids)}`;
    }
    await clearNumbers(tx, RLC);
    await tx`update institution set trn = ${trn} where id = ${RLC}`;
    const families = (await tx`select id from family where login_email = ${EMAIL}`).map((r) => r.id as string);
    if (families.length) {
      const users = await tx`select user_id from family_login where family_id in ${tx(families)}`;
      await tx`delete from family_circular_read where family_id in ${tx(families)}`;
      await tx`delete from email_send where family_id in ${tx(families)}`;
      await tx`delete from family_link where family_id in ${tx(families)}`;
      await tx`delete from family_login where family_id in ${tx(families)}`;
      for (const u of users) if (u.user_id) await tx`delete from auth.users where id = ${u.user_id}`;
    }
    if (families.length) await tx`delete from family_request where family_id in ${tx(families)}`;
    await tx`delete from circular where title = ${CIRCULAR}`;
    await tx`delete from staff_access where user_id = ${staffId}`;
    await tx`delete from user_profile where user_id = ${staffId}`;
    await tx`delete from auth.users where id = ${staffId}`;
  });
  await sql.end();
});

test("invited with the letter, chooses a password, signs in and out, forgets it; staff stays apart", async ({
  browser,
}) => {
  test.setTimeout(240_000);

  // the form, then the office approves it: the mail brings the letter and the invitation
  const applicant = await phone(browser, "form");
  await applicant.goto("/apply");
  await fillForm(applicant, STUDENT, "Raiz Learning Centre");
  await applicant.getByLabel("Email ID").first().fill(EMAIL);
  await sendForm(applicant);
  await expect(applicant.getByTestId("reference")).toBeVisible();

  const office = await (await browser.newContext()).newPage();
  await signIn(office, "officer.lc@raiz.test");
  await office.goto(`/submissions?status=all&q=${encodeURIComponent(STUDENT)}`);
  await office.getByRole("link", { name: STUDENT, exact: true }).click();
  await office.getByRole("link", { name: "Fees", exact: true }).click();
  await office.getByRole("button", { name: "Confirm and continue" }).first().click();
  await expect(office).toHaveURL(/\/fees$/);
  await office.getByRole("button", { name: "Approve" }).click();
  await expect(office.getByTestId("review-status")).toHaveText("Approved");
  const invitation = await linkIn(`${STUDENT} is admitted to Raiz Learning Centre`);

  // the link: the page names the email, tells no other site its address, and takes no short password
  const parent = await phone(browser, "parent");
  const opened = await parent.goto(invitation);
  expect(opened!.ok()).toBe(true);
  await expect(parent.getByRole("heading", { name: "Choose your password" })).toBeVisible();
  await expect(parent.getByText(EMAIL)).toBeVisible();
  await expect(parent.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
  await expect(parent.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  expect(await overflow(parent)).toBeLessThanOrEqual(0);
  const password = parent.locator('input[name="password"]');
  await password.evaluate((el) => el.removeAttribute("minlength")); // past the browser's own check, to the server's
  await choose(parent, "short");
  await expect(parent.getByText("Use at least 12 characters.").last()).toBeVisible();

  await parent.goto(invitation);
  await choose(parent, FIRST);
  await expect(parent).toHaveURL(/\/family$/);
  await expect(parent.getByRole("heading", { name: /^Good (morning|afternoon|evening), Fictional$/ })).toBeVisible();
  await expect(parent.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(parent.getByTestId("child-card")).toContainText("Class not given yet");
  expect(await overflow(parent)).toBeLessThanOrEqual(0);

  // the coordinator gives the class: the step that makes the cards
  const division = `Fam${RUN}`;
  const coordinator = await (await browser.newContext()).newPage();
  await signIn(coordinator, "coordinator@raiz.test");
  await coordinator.goto("/divisions");
  await coordinator.getByLabel("Grade", { exact: true }).selectOption({ label: "Grade 3" });
  await coordinator.waitForURL(/grade=/);
  const made = coordinator.getByTestId("new-division");
  await made.getByRole("button", { name: "New division", expanded: false }).click();
  await made.getByLabel("Division").fill(division);
  await made.getByLabel("Capacity").fill("25");
  await made.getByRole("button", { name: "Create division" }).click();
  await coordinator.getByRole("link", { name: division, exact: true }).click();
  await coordinator.getByLabel(`Select ${STUDENT}`).check();
  const queue = coordinator.getByTestId("queue");
  await queue.locator('select[name="divisionId"]').selectOption({ label: division });
  await queue.getByRole("button", { name: "Allocate" }).click();
  await expect(coordinator.getByTestId("roll")).toContainText(STUDENT);

  // Home and the child's page
  await parent.reload();
  await expect(parent.getByTestId("child-card")).toContainText(`Grade 3 ${division}`);
  await expect(parent.getByTestId("child-card")).toContainText("Raiz Learning Centre");
  expect(await violations(parent)).toEqual([]);
  await parent.getByRole("link", { name: /^Open .+ page$/ }).click();
  await expect(parent.getByRole("heading", { name: STUDENT, level: 1 })).toBeVisible();
  await expect(parent.getByText("Does not use the bus")).toBeVisible();
  expect(await violations(parent)).toEqual([]);
  expect(await overflow(parent)).toBeLessThanOrEqual(0);
  const [download] = await Promise.all([
    parent.waitForEvent("download"),
    parent.getByRole("link", { name: "Download the ID card" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^ID-card-RZ-[\d-]+-v\d+\.pdf$/);

  // a year that is not theirs: not found, in the parent's frame, with the way back
  const own = parent.url();
  await parent.goto(`/family/children/${crypto.randomUUID()}`);
  await expect(parent.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(parent.getByRole("link", { name: "Go to Home" })).toHaveAttribute("href", "/family");
  await parent.goto(own);

  // ask for a change, and take it back
  await parent.getByRole("link", { name: "Ask for a change" }).click();
  const window = parent.getByRole("dialog", { name: "Ask for a change" });
  await expect(window).toBeVisible();
  expect(await violations(parent)).toEqual([]);
  expect(await overflow(parent)).toBeLessThanOrEqual(0);
  await window.getByLabel("Health").check();
  await window.getByLabel("What should change?").fill("Allergic to peanuts.");
  await window.getByRole("button", { name: "Send" }).click();
  const asked = parent.getByTestId("family-requests");
  await expect(asked).toContainText("Allergic to peanuts.");
  await expect(asked).toContainText("Waiting");
  await asked.getByRole("button", { name: "Take back" }).click();
  await expect(asked).toContainText("Taken back");
  await parent.getByRole("link", { name: "Home" }).click();

  // the office takes a payment; the parent sees it under Fees and saves its receipt
  const [{ id: enrolmentId }] = await sql<{ id: string }[]>`select e.id from enrolment e
    join application a on a.id = e.application_id where a.student_name = ${STUDENT}`;
  await office.goto(`/fee-collection/${enrolmentId}`);
  await office.getByTestId("collect-fee").click();
  await office.getByLabel("Amount (AED)").fill("500");
  await office.getByRole("group", { name: "Payment method" }).getByText("POS", { exact: true }).click();
  await office.getByLabel("Reference").fill(`POS-${RUN}`);
  await savePayment(office);
  const receiptNo = (await office.getByTestId("receipt-no").textContent())!.trim();

  await parent.getByRole("navigation", { name: "Menu" }).getByRole("link", { name: "Fees" }).click();
  await expect(parent).toHaveURL(/\/family\/fees$/);
  await expect(parent.getByRole("link", { name: "Fees" })).toHaveAttribute("aria-current", "page");
  await expect(parent.getByTestId("fee-figures")).toContainText("Pending now");
  await expect(parent.getByTestId("fee-table")).toContainText("500");
  await expect(parent.getByTestId("family-payments")).toContainText(receiptNo);
  expect(await violations(parent)).toEqual([]);
  expect(await overflow(parent)).toBeLessThanOrEqual(0);
  await parent.getByTestId("fee-table").getByRole("link").click();
  const terms = parent.getByTestId("child-terms");
  await expect(terms).toContainText("by term");
  await expect(terms.getByTestId("child-fee-lines")).toContainText("Total fee");
  expect(await violations(parent)).toEqual([]);
  expect(await overflow(parent)).toBeLessThanOrEqual(0);
  const [receipt] = await Promise.all([
    parent.waitForEvent("download"),
    parent.getByRole("link", { name: `Download receipt ${receiptNo}` }).click(),
  ]);
  expect(receipt.suggestedFilename()).toBe(`receipt-${receiptNo}.pdf`);
  const [print] = await sql`select p.family_id, p.printed_by, p.via from document_print p
    join document d on d.id = p.document_id where d.enrolment_id = ${enrolmentId} and p.family_id is not null`;
  expect(print).toMatchObject({ printed_by: null, via: "download" });
  await parent.getByRole("link", { name: "Home" }).click();

  // no staff page opens to a family
  for (const path of ["/", "/submissions", "/portals", "/my", "/set-password"]) {
    await parent.goto(path);
    await expect(parent).toHaveURL(/\/login$/);
  }
  for (const path of ["/api/submissions/export?format=csv", "/api/students/export?format=csv"])
    expect((await parent.request.get(path)).status()).toBe(401);
  expect((await parent.request.get(`/api/documents/${crypto.randomUUID()}`)).status()).toBe(401);

  // sign out, sign in, a wrong password, and the link that has been used
  await parent.goto("/family");
  await parent.getByTestId("account-menu").click(); // on a phone it is behind one's initials
  await parent.getByRole("button", { name: "Sign out" }).click();
  await expect(parent).toHaveURL(/\/family\/sign-in$/);
  await parent.goto("/family");
  await expect(parent).toHaveURL(/\/family\/sign-in$/);
  expect(await overflow(parent)).toBeLessThanOrEqual(0);
  await familySignIn(parent, "Wrong-pass-12345");
  await expect(parent.getByText("Email or password is incorrect.")).toBeVisible();
  await familySignIn(parent, PASSWORD); // the staff password of the same email opens no family page
  await expect(parent.getByText("Email or password is incorrect.")).toBeVisible();
  await familySignIn(parent, FIRST);
  await expect(parent).toHaveURL(/\/family$/);
  await parent.goto("/family/sign-in");
  await expect(parent).toHaveURL(/\/family$/);

  // a second device, signed in with the first password
  const other = await phone(browser, "other");
  await familySignIn(other, FIRST);
  await expect(other).toHaveURL(/\/family$/);
  await other.goto(invitation);
  await expect(other.getByText("That link has expired or was already used.")).toBeVisible();
  await other.getByRole("link", { name: "Forgot password" }).click();
  await expect(other).toHaveURL(/\/family\/forgot-password$/);

  // forgot password: the same answer for anybody, the link only for a family
  const answer = "If that email belongs to a family login, a link to choose a new password is on its way.";
  await other.getByLabel("Email").fill(`nobody-${RUN}@example.com`);
  await other.getByRole("button", { name: "Send a link" }).click();
  await expect(other.getByRole("status")).toHaveText(answer);
  await other.goto("/family/forgot-password");
  expect(await overflow(other)).toBeLessThanOrEqual(0);
  await other.getByLabel("Email").fill(EMAIL.toUpperCase());
  await other.getByRole("button", { name: "Send a link" }).click();
  await expect(other.getByRole("status")).toHaveText(answer);
  const reset = await linkIn("Choose a new password for Raiz");
  const third = await phone(browser, "third");
  await third.goto(reset);
  await choose(third, SECOND);
  await expect(third).toHaveURL(/\/family$/);

  // every session from before the new password has ended
  for (const page of [parent, other]) {
    await page.goto("/family");
    await expect(page).toHaveURL(/\/family\/sign-in$/);
  }
  await familySignIn(parent, FIRST);
  await expect(parent.getByText("Email or password is incorrect.")).toBeVisible();
  await familySignIn(parent, SECOND);
  await expect(parent).toHaveURL(/\/family$/);
  const [login] = await sql`select l.last_signed_in_at, l.password_set_at from family_login l
    join family f on f.id = l.family_id where f.login_email = ${EMAIL}`;
  expect(login!.last_signed_in_at).not.toBeNull();
  expect(login!.password_set_at).not.toBeNull();

  // the same email, the staff password, the staff sign-in: a staff member, and nobody to the family's pages
  await parent.goto("/login");
  await parent.getByLabel("Email").fill(EMAIL);
  await parent.getByLabel("Password").fill(PASSWORD);
  await parent.getByRole("button", { name: "Sign in" }).click();
  await expect(landed(parent)).toBeVisible();
  await parent.goto("/family");
  await expect(parent).toHaveURL(/\/family\/sign-in$/);
});

// Stage 4, tasks 7.1, 7.2 and 7.4: the family of the test above, its child now in a class.
test("asks for leave and takes it back, asks for transport, opens a circular", async ({ browser }) => {
  test.setTimeout(120_000);
  const parent = await phone(browser, "requests");
  await familySignIn(parent, SECOND);
  await expect(parent).toHaveURL(/\/family$/);
  const [child] = await sql<{ year: string; from: string }[]>`select e.academic_year_id as year,
      (select d::date::text from generate_series(y.start_date, y.start_date + 6, interval '1 day') d
        where extract(isodow from d) < 6 order by d limit 1) as from
    from enrolment e join application a on a.id = e.application_id join academic_year y on y.id = e.academic_year_id
    where a.student_name = ${STUDENT}`;
  const menu = parent.getByRole("navigation", { name: "Menu" });
  const tall = async (target: Locator) => expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const fine = async () => {
    expect(await violations(parent)).toEqual([]);
    expect(await overflow(parent)).toBeLessThanOrEqual(0);
  };

  await menu.getByRole("link", { name: "Leave" }).click();
  await expect(parent.getByRole("heading", { name: "Leave", level: 1 })).toBeVisible();
  await fine();
  await parent.getByRole("link", { name: "Ask for leave" }).click();
  const leave = parent.getByRole("dialog", { name: "Ask for leave" });
  await expect(leave).toBeVisible();
  await fine();
  await tall(leave.getByRole("link", { name: "Cancel" }));
  // half a day is one date
  await leave.getByLabel("Half day").check();
  await expect(leave.locator('input[name="to"]')).toBeHidden();
  await leave.getByLabel("Full days").check();
  await expect(leave.locator('input[name="to"]')).toBeAttached();
  await leave.locator('input[name="from"]').fill(child!.from);
  await leave.getByLabel("Reason").fill("Family travel");
  await leave.getByRole("button", { name: "Send" }).click();
  const requests = parent.getByTestId("leave-requests");
  await expect(requests).toContainText("Family travel");
  await expect(requests).toContainText("Waiting");
  await tall(requests.getByRole("button", { name: "Take back" }));
  await requests.getByRole("button", { name: "Take back" }).click();
  await expect(requests).toContainText("Taken back");

  await menu.getByRole("link", { name: "Transport" }).click();
  await expect(parent.getByTestId("child-bus")).toContainText("Not on a bus yet");
  await fine();
  await parent.getByRole("link", { name: "Start transport" }).click();
  const start = parent.getByRole("dialog", { name: /^Start transport for / });
  // the area the form named is chosen already; another choice is read again from the server
  await expect(start.getByRole("status")).toContainText("is added to your fees");
  const before = await start.getByRole("status").textContent();
  await start.getByLabel("Pick-up and drop point").fill("Villa 12");
  await start.getByLabel("From").selectOption({ index: 1 });
  await expect(start.getByRole("status")).not.toHaveText(before!);
  await expect(start.getByLabel("Pick-up and drop point")).toHaveValue("Villa 12");
  await fine();
  await start.getByRole("button", { name: "Send" }).click();
  const transport = parent.getByTestId("transport-requests");
  await expect(transport).toContainText("Start transport");
  await expect(transport).toContainText("Waiting");
  await parent.getByRole("link", { name: "Place the pin" }).click();
  const pin = parent.getByRole("dialog", { name: "Place the pin" });
  await expect(pin).toBeVisible();
  expect(await overflow(parent)).toBeLessThanOrEqual(0);
  // nothing in the window is wider than the window
  expect(await pin.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await tall(pin.getByRole("button", { name: "Place the pin at the centre of the map" }));
  // by keyboard: move the map with its own keys, then the button under it
  const map = pin.getByRole("region", { name: "Map with the pick-up pin" });
  await expect(map).toHaveClass(/leaflet-container/);
  await map.focus();
  await parent.keyboard.press("ArrowRight");
  await pin.getByRole("button", { name: "Place the pin at the centre of the map" }).press("Enter");
  await expect(pin.getByRole("status")).toHaveText("The pin is placed.");
  await pin.getByRole("button", { name: "Save pin" }).press("Enter");
  await expect(parent.getByTestId("child-bus")).toContainText("On the map, not verified by the school yet");
  await transport.getByRole("button", { name: "Take back" }).click();
  await expect(transport).toContainText("Taken back");

  await sql`insert into circular (institution_id, academic_year_id, readers, sender, title, text, posted_by)
    values (${RLC}, ${child!.year}, 'parents', 'academic', ${CIRCULAR}, 'Gates open at 7:30.', ${staffId})`;
  await menu.getByRole("link", { name: "Circulars" }).click();
  const row = parent.getByTestId("family-circulars").getByRole("listitem").filter({ hasText: CIRCULAR });
  await expect(row).toContainText("New");
  await fine();
  await row.getByRole("link", { name: `Open ${CIRCULAR}` }).click();
  await expect(parent.getByRole("heading", { name: CIRCULAR })).toBeVisible();
  await expect(parent.getByText("Gates open at 7:30.")).toBeVisible();
  await fine();
  // opened: no longer new
  await expect.poll(async () => (await sql`select 1 from family_circular_read r join circular c on c.id = r.circular_id where c.title = ${CIRCULAR}`).length).toBe(1); // prettier-ignore
  await menu.getByRole("link", { name: "Circulars" }).click();
  await expect(row).not.toContainText("New");
});

// Stage 4, task 8.1: the bell of the same family.
test("the bell tells what is new; opening the newest reads it all", async ({ browser }) => {
  test.setTimeout(60_000);
  await sql`insert into student_remark (enrolment_id, institution_id, academic_year_id, kind, text, added_by)
    select e.id, e.institution_id, e.academic_year_id, 'appreciation', 'Fictional', ${staffId}
    from enrolment e join application a on a.id = e.application_id where a.student_name = ${STUDENT}`;
  const parent = await phone(browser, "bell");
  // the reminder's "Pay now": signed out, it opens Fees after signing in
  await parent.goto("/family/sign-in?to=fees");
  await parent.getByLabel("Email").fill(EMAIL);
  await parent.getByLabel("Password").fill(SECOND);
  await parent.getByRole("button", { name: "Sign in" }).click();
  await expect(parent).toHaveURL(/\/family\/fees$/);
  await parent.goto("/family");

  const bell = parent.getByTestId("bell");
  await expect(bell).toHaveAccessibleName(/^Notifications, \d+ new$/);
  await expect(parent.getByRole("heading", { level: 1 }).first()).toBeVisible();
  expect(await violations(parent)).toEqual([]); // the whole page, before the list covers a part of it
  await bell.click();
  await expect(parent.getByRole("heading", { name: "New for you" })).toBeVisible();
  expect(await violations(parent, "header")).toEqual([]); // a link half covered by the open list measures too small
  expect(await overflow(parent)).toBeLessThanOrEqual(0);
  const item = parent.locator("#bell-items").getByRole("button", { name: /New appreciation for / });
  await expect(item).toContainText("Open");
  await item.click();
  await expect(parent).toHaveURL(/\/family\/children\//);
  await expect(bell).toHaveAccessibleName("Notifications");
  await bell.click();
  await expect(item).toContainText(", read");
});
