import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";
import { formatMonth } from "../../lib/format";
import { PASSWORD, RUN, signIn, signOut, unlock } from "./helpers";

// M18: the HR portal at Raiz Learning Centre. Fictional people only.
test.describe.configure({ mode: "serial" });
const NAME = `Khadija Example ${RUN}`;
const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });
const inDays = (n: number) => new Date(Date.parse(TODAY) + n * 86_400_000).toISOString().slice(0, 10);
const EMAIL = `khadija-${RUN}@example.com`;
const MONTH = formatMonth(TODAY);
const RLC = "22222222-2222-4222-8222-222222222222";
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:44324";
let profile = "";

test.afterAll(async () => {
  const sql = postgres(process.env.DATABASE_URL!);
  const people = await sql<{ id: string }[]>`select id from staff_member where full_name = ${NAME}`;
  const person = sql(people.length ? people.map((p) => p.id) : [RLC]); // nobody's id when the first test failed
  const jobs = sql`select id from staff_employment where staff_id in ${person}`;
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`; // a finalized month never changes, by trigger
    await tx`delete from email_send where salary_line_id in (select id from salary_line where employment_id in (${jobs}))`;
    await tx`delete from salary_paid where run_id in (select id from salary_run where institution_id = ${RLC})`;
    await tx`delete from salary_part where employment_id in (${jobs})`;
    await tx`delete from salary_line where employment_id in (${jobs})`;
    await tx`delete from salary_run where institution_id = ${RLC}`;
    await tx`delete from staff_leave where employment_id in (${jobs})`;
  });
  await sql`delete from salary_adjustment where employment_id in (${jobs})`;
  await sql`delete from salary_advance where employment_id in (${jobs})`;
  await sql`delete from staff_file where staff_id in ${person}`;
  await sql`delete from staff_salary where employment_id in (${jobs})`;
  await sql`delete from staff_employment where staff_id in ${person}`;
  await sql`delete from staff_member where id in ${person}`;
  await sql`delete from auth.users where email = ${EMAIL}`; // the profile and the roles go with it
  await sql`delete from hr_list_item where name = ${`Nurse ${RUN}`}`;
  await sql.end();
});

/** Add staff (H4) points out whoever Raiz knows as soon as the name is left. */
const pointedOut = async (page: Page, name: string) => {
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Nationality").focus();
  return page.getByTestId("same-people");
};

test("HR adds a staff member, and the profile opens", async ({ page }) => {
  await signIn(page, "hr.lc@raiz.test");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Staff" }).click();
  await page.getByRole("link", { name: "Add staff" }).click();
  // the form at once; nobody by this name yet, and what was typed is never in the address
  await expect(await pointedOut(page, NAME)).toBeEmpty();
  expect(page.url()).not.toContain("Khadija");
  await page.getByLabel("Date of birth").fill("1996-06-09");
  await page.getByLabel("Gender").selectOption("Female");
  await page.getByLabel("Nationality").fill("Indian");
  await page.getByLabel("Mobile").fill("50 000 0002");
  await page.getByLabel("Emergency contact number").fill("50 000 0003");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Job title").selectOption("Office assistant");
  await page.getByLabel("Department").selectOption("Office");
  await page.getByLabel("Joining date").fill(TODAY);
  await page.getByLabel("Basic salary").fill("2200");
  await page.getByLabel("Housing allowance, 0 if none").fill("900");
  await page.getByLabel("Transport allowance, 0 if none").fill("400");
  await expect(page.getByText("Total AED 3,500")).toBeVisible();
  await page.getByLabel("Bank", { exact: true }).fill("Example Bank");
  await page.getByLabel("IBAN").fill("AE08 0331 2345 6789 0123 456");
  const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#456" } })
    .png()
    .toBuffer();
  await page.getByLabel("Visa", { exact: true }).setInputFiles({ name: "visa.png", mimeType: "image/png", buffer: png }); // prettier-ignore
  await page.getByLabel("Visa expires").fill(inDays(15));
  await expect(page.getByRole("button", { name: "Remove visa.png from Visa" })).toBeVisible(); // it was sent
  // a mistyped IBAN is refused, and what was typed stays
  await page.getByRole("button", { name: "Add staff member" }).click();
  await expect(page.getByText("The IBAN's check digits do not match")).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveValue(NAME);
  await page.getByLabel("IBAN").fill("AE07 0331 2345 6789 0123 456");
  await page.getByRole("button", { name: "Add staff member" }).click();

  await expect(page.getByRole("heading", { name: NAME, level: 1 })).toBeVisible();
  profile = page.url();
  await expect(page.getByTestId("salary").getByRole("row").nth(1)).toContainText("now2,2009004003,500");
  // a small laptop: the salary's table scrolls in its own box, the page does not, and its header still sticks to the page
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 1024, height: 400 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth))
    .toBe(true);
  const box = page.getByTestId("salary").locator("..");
  await expect(box).toHaveAttribute("data-more", "true");
  const header = await box.evaluate((el) => {
    const th = el.querySelector("th")!;
    window.scrollTo({ top: window.scrollY + th.getBoundingClientRect().top + 15, behavior: "instant" });
    return th.getBoundingClientRect().top;
  });
  expect(header).toBeCloseTo(0, 0); // -15 in a box that is a scroll container both ways
  await page.setViewportSize(size);
  const visa = page.getByTestId("work-documents").getByRole("row", { name: /^Visa/ }); // the employer's, not the person's
  await expect(visa).toContainText("15 days");
  const [file] = await Promise.all([page.waitForEvent("popup"), visa.getByRole("link", { name: "Open Visa" }).click()]);
  await file.close();

  await page.getByRole("link", { name: "Staff" }).first().click();
  const row = page.getByTestId("staff").getByRole("row", { name: new RegExp(NAME) });
  await expect(row).toContainText("Visa, 15 days");
  await expect(row).toContainText("no ministry number yet");
});

test("a raise goes in behind its switch, and the months before keep theirs", async ({ page }) => {
  await signIn(page, "hr.lc@raiz.test");
  await page.goto(profile);
  await unlock(page, "Salary");
  await page.getByLabel("From").selectOption({ index: 3 }); // two months from now
  await page.getByLabel("Basic salary").fill("2500");
  await page.getByRole("button", { name: "Save" }).click();
  const rows = page.getByTestId("salary").getByRole("row");
  await expect(rows.nth(1)).toContainText("2,5009004003,800");
  await expect(rows.nth(2)).toContainText("now2,2009004003,500");
});

test("HR keeps the short lists, and a new job title can be chosen", async ({ page }) => {
  await signIn(page, "hr.lc@raiz.test");
  await page.goto("/hr/setup");
  await unlock(page, "Short lists");
  await page.getByRole("button", { name: "Add job title" }).click();
  await page.getByLabel("Add job title: name").fill(`Nurse ${RUN}`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`Office assistant · Nurse ${RUN}`)).toBeVisible();
  await page.goto(profile);
  await unlock(page, "Job");
  await page.getByLabel("Job title").selectOption(`Nurse ${RUN}`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`Nurse ${RUN}`)).toBeVisible();
});

test("HR invites to a login that opens only My page; an admin gives the first role; HR removes the person and takes it back", async ({
  page,
}) => {
  await signIn(page, "hr.lc@raiz.test");
  const listed = page.getByTestId("staff").getByRole("row", { name: new RegExp(NAME) });
  await page.goto("/hr/staff");
  await expect(listed).toContainText("No login");
  await page.goto(profile);
  await expect(page.getByRole("switch", { name: "Unlock Login and roles" })).toHaveCount(0); // not HR's to give
  await expect(page.getByText(`an invitation goes to ${EMAIL}`)).toBeVisible();
  await page.getByRole("button", { name: "Invite to a login" }).click();
  await expect(page.getByRole("button", { name: "Invite to a login" })).toHaveCount(0);
  await page.goto("/hr/staff");
  await expect(listed).toContainText("My page only");
  await signOut(page);

  // the invitation's link is passwords.spec's; here the login gets its password straight away
  const sql = postgres(process.env.DATABASE_URL!);
  await sql`update auth.users set encrypted_password = extensions.crypt(${PASSWORD}, extensions.gen_salt('bf')),
    email_confirmed_at = now() where email = ${EMAIL}`;
  await sql.end();
  await signIn(page, EMAIL);
  await expect(page).toHaveURL(/\/my$/);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "My appraisals" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "My warnings" })).toHaveCount(0); // none yet
  for (const path of ["/submissions", "/students", "/fee-collection", "/accounts", "/hr", profile, "/masters"])
    expect((await page.goto(path))?.status(), path).toBe(404);
  await page.goto("/my");
  await signOut(page);

  await signIn(page, "hr.lc@raiz.test");
  await page.goto(profile);
  await page.getByRole("link", { name: "Remove staff member" }).click();
  const dialog = page.getByRole("dialog", { name: `Remove ${NAME}?` });
  await dialog.getByLabel("Last working day").fill(inDays(30));
  await dialog.getByLabel("Reason").selectOption("Resigned");
  await dialog.getByRole("button", { name: "Remove staff member" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Last working day" })).toBeVisible();
  await page.getByRole("button", { name: "Take back the leaving" }).click();
  await expect(page.getByRole("link", { name: "Remove staff member" })).toBeVisible();

  // a move starts the employment at the other institution, for its HR to complete, and is taken back too
  await page.getByRole("link", { name: "Remove staff member" }).click();
  await dialog.getByLabel("Last working day").fill(inDays(30));
  await dialog.getByLabel("Reason").selectOption("Moves to the other institution");
  await expect(dialog).toContainText("starts one at Raiz Global from the next day");
  await expect(dialog.getByLabel("Keep the roles here")).toHaveCount(0); // whoever gives roles may
  await dialog.getByRole("button", { name: "Remove staff member" }).click();
  const earlier = page.getByTestId("earlier");
  await expect(page.getByRole("listitem").filter({ hasText: "Raiz Global since" })).toBeVisible();
  await page.getByRole("link", { name: "Staff" }).first().click();
  await page.getByRole("link", { name: "Add staff" }).click();
  await expect(await pointedOut(page, NAME)).toContainText("leaves Raiz Learning Centre on");
  await signOut(page);

  await signIn(page, "admin@raiz.test"); // HR work at Raiz Global is the super admin's here
  await page.goto("/hr/staff/new?institution=11111111-1111-4111-8111-111111111111");
  const same = await pointedOut(page, NAME);
  await expect(same).toContainText("starts at Raiz Global on");
  await expect(same).toContainText("Same name");
  await expect(same.getByLabel("Save anyway")).toBeVisible();
  await page.goto("/hr?institution=11111111-1111-4111-8111-111111111111");
  await page.getByRole("link", { name: new RegExp(`Complete the job and salary of ${NAME}`) }).click();
  await expect(page.getByRole("heading", { name: NAME, level: 1 })).toBeVisible();
  await expect(earlier.getByRole("row").nth(1)).toContainText("Raiz Learning Centre");
  await page.goto(profile);
  await page.getByRole("button", { name: "Take back the leaving" }).click();
  await expect(page.getByRole("link", { name: "Remove staff member" })).toBeVisible();
  await expect(earlier).toHaveCount(0);
  await signOut(page);

  await signIn(page, "admin.lc@raiz.test"); // an admin gives roles in their own institution
  await page.goto(profile);
  await unlock(page, "Login and roles");
  await expect(page.getByText("Without a role the login opens only My page.")).toBeVisible();
  await page.getByRole("group", { name: "Raiz Learning Centre" }).getByLabel("Teacher").check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("switch", { name: "Unlock Login and roles" })).not.toBeChecked(); // saved, locked again
  await page.goto("/hr/staff");
  await expect(page.getByTestId("staff").getByRole("row", { name: new RegExp(NAME) })).toContainText("Teacher");
});

test("leave is entered on the day, counted in working days, and verified", async ({ page }) => {
  // a Monday to the Tuesday of the week after: eight working days, at least two weeks ahead
  const day = new Date(Date.parse(inDays(14)));
  day.setUTCDate(day.getUTCDate() + ((8 - day.getUTCDay()) % 7));
  const [from, to] = [0, 8].map((n) => new Date(day.getTime() + n * 86_400_000).toISOString().slice(0, 10));
  await signIn(page, "hr.lc@raiz.test");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Leave" }).click();
  await page.getByRole("link", { name: "Add leave" }).click();
  const add = page.getByRole("dialog", { name: "Add leave" });
  await add.getByRole("combobox", { name: "Who" }).selectOption({ label: NAME });
  await add.getByLabel("From").fill(from);
  await add.locator('[name="to"]').fill(to);
  await expect(add.getByText(/Counts \d+ working days/)).toBeVisible();
  await add.getByRole("button", { name: "Add leave" }).click();
  const row = page.getByTestId("leave").getByRole("row", { name: new RegExp(NAME) });
  await expect(row).toContainText("To verify");
  await row.getByRole("link", { name: /^Verify the leave of/ }).click();
  const verify = page.getByRole("dialog", { name: new RegExp(`^Verify: ${NAME}`) });
  await verify.getByLabel("Unpaid").check();
  await verify.getByLabel("basic salary").check();
  await verify.getByRole("button", { name: "Verify" }).click();
  await expect(row).toContainText("Unpaid");
  await expect(row).toContainText("off basic salary");
  // the year's totals on the profile lead back to the list
  await page.goto(profile);
  await page.getByRole("link", { name: "All leave" }).click();
  await expect(row).toContainText("off basic salary");
});

test("the month's draft fills itself, and HR adds a bonus and an advance", async ({ page }) => {
  await signIn(page, "hr.lc@raiz.test");
  const menu = page.getByRole("navigation", { name: "Main" });
  await menu.getByRole("link", { name: "Salaries" }).click();
  const row = page.getByTestId("salaries").getByRole("row", { name: new RegExp(NAME) });
  await expect(row).toContainText("joined");
  await page.getByRole("link", { name: "Add bonus" }).click();
  const bonus = page.getByRole("dialog", { name: /^Add bonus/ });
  await bonus.getByLabel("Amount for each (AED)").fill("300");
  await bonus.getByLabel("What for").fill("Open day");
  await bonus.getByLabel(NAME, { exact: true }).check();
  await expect(bonus.getByLabel(`Amount for ${NAME}`)).toHaveValue("300");
  await bonus.getByLabel(`Amount for ${NAME}`).fill("250.50");
  await bonus.getByRole("button", { name: "Add" }).click();
  // a figure shows where it comes from, and what was added by mistake is taken off again
  await row.getByRole("link", { name: new RegExp(`^250\\.50.*bonus of ${NAME}`) }).click();
  const from = page.getByRole("dialog", { name: new RegExp(`^${NAME}: bonus`) });
  await expect(from).toContainText("Open day");
  await from.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); // nothing is left to explain
  await expect(row.getByRole("link", { name: /bonus/ })).toHaveCount(0);

  await page.getByRole("link", { name: "Add advance" }).click();
  const advance = page.getByRole("dialog", { name: "Add advance" });
  await advance.getByLabel("Who").selectOption({ label: NAME });
  await advance.getByLabel("Amount (AED)").fill("800");
  await advance.getByLabel("Take back over").selectOption("2 months");
  await advance.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await menu.getByRole("link", { name: "Advances" }).click();
  const owed = page.getByTestId("advances").getByRole("row", { name: new RegExp(NAME) });
  await expect(owed).toContainText("To pay out");
  await expect(owed).toContainText("2 months, from");
  await owed.getByRole("button", { name: "Remove" }).click();
  await expect(owed).toHaveCount(0);
});

test("the month is finalized and paid, and the slip is the person's own", async ({ page }) => {
  await signIn(page, "hr.lc@raiz.test");
  await page.goto("/hr");
  await page.getByRole("link", { name: `Open the salaries of ${MONTH}` }).click();
  // exact: from the 25th the dashboard, still on screen, has a link that says "Finalize the salaries of …" too
  await page.getByRole("link", { name: "Finalize", exact: true }).click();
  const finalize = page.getByRole("dialog", { name: `Finalize ${MONTH}?` });
  await expect(finalize).toContainText("has no ministry number and is left out of the bank file");
  await finalize.getByRole("button", { name: `Finalize ${MONTH}` }).click();
  await expect(page.getByText(/^Finalized /)).toBeVisible();
  // from here it is the accountant's: HR has the slips, and no Paid
  await expect(page.getByText(/^Finalized .*, to be paid by the accountant$/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Paid", exact: true })).toHaveCount(0);
  const [slips] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("link", { name: "Salary slips (PDF)" }).click(),
  ]);
  await slips.close();
  await signOut(page);

  await signIn(page, "admin.lc@raiz.test"); // keeps the accounts too
  await page.goto("/accounts/owed");
  const salaries = page.getByTestId("salaries-to-pay");
  await expect(salaries.getByRole("row", { name: new RegExp(MONTH) })).toHaveCount(1);
  await salaries.getByRole("link", { name: `Pay: ${MONTH}` }).click();
  const paid = page.getByRole("dialog", { name: `Is ${MONTH} paid?` });
  await paid.getByRole("button", { name: "Paid", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(salaries).toHaveCount(0);
  await signOut(page);

  // the slip comes by email, once
  const found = async () => {
    const r = await fetch(`${MAILPIT}/api/v1/messages?limit=500`);
    const { messages } = (await r.json()) as { messages: { Subject: string; Attachments: number; To: { Address: string }[] }[] }; // prettier-ignore
    return messages.filter((m) => m.Subject === `Salary slip · ${MONTH}` && m.To[0].Address === EMAIL).map((m) => m.Attachments); // prettier-ignore
  };
  await expect.poll(found, { timeout: 30_000 }).toEqual([1]);

  const sql = postgres(process.env.DATABASE_URL!);
  const [{ id: run }] = await sql`select id from salary_run where institution_id = ${RLC}`;
  await sql.end();
  await signIn(page, EMAIL);
  await expect(page).toHaveURL(/\/my$/); // a teacher has no dashboard: this is their first page
  const row = page.getByTestId("my-slips").getByRole("row", { name: new RegExp(MONTH) });
  const slip = (await row.getByRole("link").getAttribute("href"))!;
  const pdf = await page.request.get(slip);
  expect([pdf.status(), pdf.headers()["content-type"]]).toEqual([200, "application/pdf"]);
  expect((await page.request.get(`/api/salary-slips/${run}`)).status()).toBe(404); // everybody's
  for (const path of ["/hr", profile, "/hr/salaries"]) expect((await page.goto(path))?.status(), path).toBe(404);

  await page.goto("/my");
  await page.getByRole("button", { name: "Notifications, 1 new" }).click();
  await page.getByRole("button", { name: `Your salary slip of ${MONTH}` }).click();
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible(); // read
  await signOut(page);
  await signIn(page, "officer@raiz.test"); // another institution's: nothing of it
  expect((await page.request.get(slip)).status()).toBe(404);
});

test("the super admin sees the list to check once", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  await page.goto("/hr/setup");
  const officer = page.getByTestId("join").getByRole("row", { name: /^officer@raiz\.test/ });
  await expect(officer.getByRole("combobox")).toContainText("Nobody: this login ends");
});

test("the institution admin reads a profile and changes nothing; the coordinator has none", async ({ page }) => {
  await signIn(page, "admin.lc@raiz.test");
  await page.goto(profile);
  await expect(page.getByRole("heading", { name: NAME, level: 1 })).toBeVisible();
  await expect(page.getByRole("switch")).toHaveCount(1); // Login and roles, as in Masters
  await page.goto("/hr/staff");
  await expect(page.getByRole("link", { name: "Add staff" })).toHaveCount(0);
  await signOut(page);
  await signIn(page, "coordinator@raiz.test");
  await expect(page.getByRole("link", { name: "Staff", exact: true })).toHaveCount(0);
  for (const path of [profile, "/hr/staff", "/hr/staff/new", "/hr/setup"])
    expect((await page.goto(path))?.status(), path).toBe(404);
});
