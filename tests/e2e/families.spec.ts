import { createRequire } from "node:module";
import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import { confirmFromList, fillForm, RUN, sendForm, signIn } from "./helpers";

// Stage 4 PR 3 (P11): the office opens Families, answers one request and declines another, changes the login email
// behind the switch (the old login is out: page, password and Supabase session), sends a new invitation and adds a
// child. The requests are made in the database: the parent's own screen comes with PR 4.
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:44324";
const sql = postgres(process.env.DATABASE_URL!);
const OLD = `fam-old-${RUN}@example.com`;
const NEW = `fam-new-${RUN}@example.com`;
const OTHER = `fam-other-${RUN}@example.com`;
const CHILD = `Family Amna ${RUN}`;
const BROTHER = `Family Bader ${RUN}`;
const FIRST = "First-pass-12345";
const SECOND = "Second-pass-12345";
const PHONE = { width: 375, height: 812 };
const SHOTS = process.env.FAMILY_SHOTS; // a folder for the pictures a person compares with the drawing (P11)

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
    // WCAG's own rules: the actions column has no header as drawn (P11), which only a best-practice rule names
    const wcag = { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } };
    const r = await axe.run(document, wcag);
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  });
}

/** Desktop and phone pictures of what is on the screen, and no sideways scroll on the phone. */
async function look(page: Page, name: string) {
  for (const [size, viewport] of [
    ["1440", { width: 1440, height: 900 }],
    ["375", PHONE],
  ] as const) {
    await page.setViewportSize(viewport);
    expect(await overflow(page), `${name} at ${size}`).toBeLessThanOrEqual(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${size}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
}

/** The link in the newest mail to this address with this subject, other than those already read. */
async function linkIn(to: string, subject: RegExp, not: string[] = []) {
  let path = "";
  await expect
    .poll(
      async () => {
        const res = await fetch(`${MAILPIT}/api/v1/messages?limit=500`);
        const { messages } = (await res.json()) as {
          messages: { ID: string; Subject: string; To: { Address: string }[] }[];
        };
        const found = messages.find((m) => subject.test(m.Subject) && m.To.some((t) => t.Address === to));
        if (!found) return "";
        const { Text } = (await (await fetch(`${MAILPIT}/api/v1/message/${found.ID}`)).json()) as { Text: string };
        const url = new URL(/https?:\/\/\S+\/family\/choose-password\?token=\S+/.exec(Text)![0]);
        path = not.includes(url.pathname + url.search) ? "" : url.pathname + url.search;
        return path;
      },
      { timeout: 30_000 },
    )
    .not.toBe("");
  return path;
}

const phone = async (browser: Browser, who: string) =>
  (
    await browser.newContext({ viewport: PHONE, extraHTTPHeaders: { "x-forwarded-for": `e2e-fam-${RUN}-${who}` } })
  ).newPage();

async function familySignIn(page: Page, email: string, password: string) {
  await page.goto("/family/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}
const refused = (page: Page) => expect(page.getByText("Email or password is incorrect.")).toBeVisible();

async function choose(page: Page, link: string, password: string) {
  await page.goto(link);
  await page.getByLabel("Password", { exact: false }).first().fill(password);
  await page.getByLabel("Password again").fill(password);
  await page.getByRole("button", { name: "Save and open Raiz" }).click();
  await expect(page).toHaveURL(/\/family$/);
}

async function admit(browser: Browser, office: Page, name: string, email: string, villa: string) {
  const form = await phone(browser, name);
  await form.goto("/apply");
  await form.waitForLoadState("networkidle"); // a choice made before the page is live is lost to it
  await fillForm(form, name, "Raiz Learning Centre");
  await form.getByLabel("Email ID").first().fill(email);
  await form.getByLabel("Villa details").fill(villa);
  await sendForm(form);
  await expect(form.getByTestId("reference")).toBeVisible();
  await confirmFromList(office, name);
  await office.getByRole("button", { name: "Approve" }).click();
  await expect(office.getByTestId("review-status")).toHaveText("Approved");
}

const familyOf = async (name: string) =>
  (await sql`select s.id as "studentId", s.family_id as "familyId" from student s where s.full_name = ${name}`)[0]!;

test.afterAll(async () => {
  // this run's families lose their logins and requests; the students stay, as other specs' do
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const families = (await tx`select family_id as id from student where full_name in (${CHILD}, ${BROTHER})`).map(
      (r) => r.id as string,
    );
    if (families.length) {
      await tx`delete from family_request where family_id in ${tx(families)}`;
      await tx`delete from auth.users where email in ${tx(families.map((id) => `family-${id}@parents.raiz.invalid`))}`;
      await tx`delete from family_link where family_id in ${tx(families)}`;
      await tx`delete from family_login where family_id in ${tx(families)}`;
      await tx`update family set login_email = null where id in ${tx(families)}`;
    }
  });
  await sql.end();
});

test("the office keeps a family: its requests, its login, a new invitation and a brother", async ({ browser }) => {
  test.setTimeout(240_000);
  const office = await (await browser.newContext()).newPage();
  await signIn(office, "officer.lc@raiz.test");
  await admit(browser, office, CHILD, OLD, "Villa 12");
  await admit(browser, office, BROTHER, OTHER, "Villa 30");
  const { familyId, studentId } = await familyOf(CHILD);

  // the parent chooses a password from the letter's mail and is in
  const parent = await phone(browser, "parent");
  await choose(parent, await linkIn(OLD, /is admitted to/), FIRST);
  const [{ userId }] = await sql`select user_id as "userId" from family_login where family_id = ${familyId}`;
  const sessions = async () =>
    Number((await sql`select count(*) as n from auth.sessions where user_id = ${userId}`)[0]!.n);
  expect(await sessions()).toBeGreaterThan(0);

  // two requests wait
  const asker = crypto.randomUUID();
  await sql`insert into family_request (family_id, about, ask, asked_by)
    values (${familyId}, 'contacts', 'My new number is +971 50 000 0120.', ${asker})`;
  await sql`insert into family_request (family_id, student_id, about, ask, asked_by)
    values (${familyId}, ${studentId}, 'health', 'She now uses an inhaler.', ${asker})`;

  await office.goto("/portals");
  await office.getByRole("link", { name: /^Admission/ }).click();
  await office.getByRole("link", { name: /^Families/ }).click();
  await expect(office.getByRole("heading", { name: "Families", level: 1 })).toBeVisible();
  const row = (ask: string) => office.getByTestId("families").getByRole("row").filter({ hasText: ask });
  await look(office, "requests");
  expect(await violations(office)).toEqual([]);

  // answer the number
  await row("My new number")
    .getByRole("link", { name: /^Answer/ })
    .click();
  const window = office.getByRole("dialog");
  await expect(window.getByRole("heading", { name: "Fictional Father’s request" })).toBeVisible();
  await expect(window.getByText("Changed for Family.", { exact: false })).toBeVisible();
  await look(office, "answer-window");
  await window.locator('input[name="fatherMobile"]').fill("50 000 0120");
  await window.getByRole("button", { name: "Save and answer" }).click();
  await expect(window).toBeHidden();
  await expect(row("My new number")).toHaveCount(0);
  const [father] = await sql`select mobile from guardian where family_id = ${familyId} and relation = 'father'`;
  expect(father!.mobile).toBe("+971500000120");

  // decline the other, with the reason the parent sees
  await row("inhaler")
    .getByRole("link", { name: /^Answer/ })
    .click();
  await window.getByRole("link", { name: "Decline…" }).click();
  await window.getByLabel("Reason").fill("Please bring the doctor’s note.");
  await window.getByRole("button", { name: "Decline" }).click();
  await expect(window).toBeHidden();
  await expect(office.getByText("No request is waiting.")).toBeVisible();

  // the other tabs
  await office.getByRole("link", { name: /^No login yet/ }).click();
  await expect(row(BROTHER)).toBeVisible();
  await look(office, "no-login");
  await office.getByRole("link", { name: "All families" }).click();
  await expect(row(CHILD)).toBeVisible();
  await look(office, "all-families");
  // "Invite all" takes an invitation older than 7 days; both of this test's are of today, so one is aged
  const aged = await familyOf(BROTHER);
  await sql`update family_login set invited_at = now() - interval '8 days' where family_id = ${aged.familyId}`;
  await office.reload();
  await office.getByRole("link", { name: /^Invite all/ }).click();
  await look(office, "invite-all");
  await expect(window.getByText("They go out about 40 at a time.", { exact: false })).toBeVisible();
  await window.getByRole("button", { name: "Close" }).click(); // not pressed: it would mail every test family
  await office.goto(`/families/${familyId}`);
  await look(office, "record");
  expect(await violations(office)).toEqual([]);

  // the login email, behind the switch
  await office.getByRole("switch", { name: "Unlock Login" }).click();
  await office.getByRole("alertdialog").getByRole("button", { name: "Unlock", exact: true }).click();
  await office.getByLabel("Login email").fill(OTHER);
  await office.getByRole("button", { name: "Save" }).click();
  await expect(office.getByText("Another family already has this email.").first()).toBeVisible();
  await office.getByLabel("Login email").fill(NEW);
  await office.getByRole("button", { name: "Save" }).click();
  await expect(office.getByText(NEW)).toBeVisible();
  await expect.poll(sessions).toBe(0); // the sign-out through the admin API
  await parent.goto("/family");
  await expect(parent).toHaveURL(/\/family\/sign-in$/);
  await familySignIn(parent, OLD, FIRST);
  await refused(parent);
  await familySignIn(parent, NEW, FIRST); // the old password does not open the new login
  await refused(parent);

  // the new address was invited; a second invitation within a minute is refused, later it ends the first
  const invited = await linkIn(NEW, /^Your Raiz login$/);
  const again = office.getByRole("button", { name: "Send a new invitation" });
  await again.click();
  await expect(office.getByText("An invitation went out less than a minute ago.")).toBeVisible();
  await sql`update family_login set invited_at = now() - interval '2 minutes' where family_id = ${familyId}`;
  await again.click();
  await expect(office.getByText("The invitation is on its way.")).toBeVisible();
  const newer = await linkIn(NEW, /^Your Raiz login$/, [invited]);
  await parent.goto(invited);
  await expect(parent.getByText("That link has expired or was already used.")).toBeVisible();
  await choose(parent, newer, SECOND);
  await parent.getByTestId("account-menu").click(); // on a phone it is behind one's initials
  await parent.getByRole("button", { name: "Sign out" }).click();
  await expect(parent).toHaveURL(/\/family\/sign-in$/); // still signed in, the sign-in page would send them home
  await familySignIn(parent, NEW, SECOND);
  await expect(parent).toHaveURL(/\/family$/);

  // the brother, whose form gave another email
  const brother = await familyOf(BROTHER);
  await office.reload();
  await expect(office.getByTestId("family-emails")).toContainText("Invitation to sign in");
  await office.getByRole("link", { name: "Add a child" }).click();
  await window.getByLabel("Name or admission number").fill(BROTHER);
  await window.getByLabel(BROTHER).check();
  await look(office, "add-a-child");
  await window.getByRole("button", { name: "Add to this family" }).click();
  await expect(office.getByTestId("children").getByRole("row").filter({ hasText: BROTHER })).toBeVisible();
  const [left] = await sql`select f.login_email as email, l.closed_at as closed from family f
    join family_login l on l.family_id = f.id where f.id = ${brother.familyId}`;
  expect(left).toMatchObject({ email: null });
  expect(left!.closed).not.toBeNull();
  await office.goto(`/families/${familyId}`);
  await look(office, "record-after");

  // the student's page shows the Email and takes none
  await office.getByTestId("children").getByRole("link", { name: CHILD }).click();
  await office.getByRole("switch", { name: "Unlock Student" }).click();
  await office.getByRole("alertdialog").getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(office.getByLabel("Name", { exact: true }).first()).toBeVisible();
  await expect(office.locator('input[name="email"]')).toHaveCount(0);
});
