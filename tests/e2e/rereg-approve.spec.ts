import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";
import { confirmFromList, fillForm, PASSWORD, RUN, sendForm, signIn } from "./helpers";

// Stage 5, task 5.2 (Y6): the officer approves a year's answers, many at once, and one with something to check alone.
const RLC = "22222222-2222-4222-8222-222222222222";
// two first names, as the parent's page names the child by it
const CLEAN = { first: `Yan${RUN}`, name: `Yan${RUN} Fictional`, email: `yan-${RUN}@example.com` };
// no photo on the record or with the answer: something to check
const CHECK = { first: `Yul${RUN}`, name: `Yul${RUN} Fictional`, email: `yul-${RUN}@example.com` };
const sql = postgres(process.env.DATABASE_URL!);
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
}).auth.admin;
let year = "";
const users: string[] = [];
const families: string[] = [];

// the seed ends at 2027–2028, so the year asked about is this spec's own, priced and gone again with everything of it
test.beforeAll(async () => {
  const [made] = await sql`insert into academic_year (institution_id, label, start_date, end_date, term_months)
    values (${RLC}, '2028-2029', '2028-04-01', '2029-03-31', '{7,480,3584}') returning id`;
  year = made!.id;
  await sql`insert into tuition_rate (institution_id, academic_year_id, program_id, grade_id, annual_new, annual_rereg)
    select institution_id, ${year}, program_id, id, 6500, 6000 from grade
    where institution_id = ${RLC} and name = 'GRADE-4'`;
});
test.afterAll(async () => {
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const places = tx`select id from enrolment where academic_year_id = ${year}`;
    const plans = tx`select id from fee_plan where academic_year_id = ${year}`;
    await tx`delete from re_registration where academic_year_id = ${year}`;
    await tx`delete from document where enrolment_id in (${places})`;
    await tx`delete from email_send where family_id = any(${families}::uuid[]) or enrolment_id in (${places})`;
    await tx`delete from fee_plan_line where fee_plan_id in (${plans})`;
    await tx`delete from discount where fee_plan_id in (${plans})`;
    await tx`delete from enrolment where academic_year_id = ${year}`;
    await tx`delete from fee_plan where academic_year_id = ${year}`;
    await tx`delete from application where academic_year_id = ${year}`;
    await tx`delete from tuition_rate where academic_year_id = ${year}`;
    await tx`delete from academic_year where id = ${year}`;
    await tx`delete from family_link where family_id = any(${families}::uuid[])`;
    await tx`delete from family_login where family_id = any(${families}::uuid[])`;
    await tx`delete from auth.users where id = any(${users}::uuid[])`;
  });
  await sql.end();
});

const fits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

/** A child with a place of this year, approved by the office, asked about next year. */
async function placedChild(browser: Browser, office: Page, child: typeof CLEAN, photo: boolean) {
  const ctx = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": `e2e-yapprove-${child.first}-form` },
  });
  const page = await ctx.newPage();
  await page.goto("/apply");
  await fillForm(page, child.name, "Raiz Learning Centre");
  await page.getByLabel("Email ID").first().fill(child.email);
  if (photo) {
    const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#456" } })
      .png()
      .toBuffer();
    await page.setInputFiles('input[name="photo"]', { name: "photo.png", mimeType: "image/png", buffer: png });
  }
  await sendForm(page);
  await expect(page.getByTestId("reference")).toBeVisible();
  await ctx.close();

  await confirmFromList(office, child.name);
  await office.getByRole("button", { name: "Approve" }).click();
  await expect(office.getByTestId("review-status")).toHaveText("Approved");

  const [e] = await sql`select e.id, e.student_id, s.family_id from enrolment e
    join student s on s.id = e.student_id where s.full_name = ${child.name}`;
  families.push(e!.family_id);
  const { data, error } = await admin.createUser({
    email: `family-${e!.family_id}@parents.raiz.invalid`,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error) throw error;
  users.push(data.user.id);
  await sql`insert into family_login (family_id, user_id, password_set_at)
    values (${e!.family_id}, ${data.user.id}, now())
    on conflict (family_id) do update set user_id = excluded.user_id, password_set_at = now(), closed_at = null`;
  await sql`insert into re_registration (student_id, academic_year_id, institution_id, enrolment_id, asked_at)
    values (${e!.student_id}, ${year}, ${RLC}, ${e!.id}, now())`;
}

/** The parent sends the child's answer, with a new address if one is given. */
async function answer(browser: Browser, child: typeof CLEAN, address?: string) {
  const ctx = await browser.newContext({
    viewport: { width: 375, height: 812 },
    extraHTTPHeaders: { "x-forwarded-for": `e2e-yapprove-${child.first}-parent` },
  });
  const parent = await ctx.newPage();
  await parent.goto("/family/sign-in");
  await parent.getByLabel("Email").fill(child.email);
  await parent.getByLabel("Password").fill(PASSWORD);
  await parent.getByRole("button", { name: "Sign in" }).click();
  await expect(parent).toHaveURL(/\/family$/);
  const card = parent.getByTestId("next-year");
  await card.getByRole("link", { name: `Re-register ${child.first}` }).click();
  if (address) {
    await parent.getByRole("button", { name: "Change Home" }).click();
    const change = parent.getByRole("dialog", { name: "Change: Home and Transport" });
    await change.getByLabel("Address").fill(address);
    await change.getByRole("button", { name: "Save" }).click();
    await expect(change).toBeHidden();
  }
  await parent.getByRole("button", { name: `Re-register ${child.first}` }).click();
  await expect(card).toContainText("Sent, waiting for the school");
  await ctx.close();
}

test("an officer approves a year's answers, and one with something to check on its own page", async ({ browser }) => {
  test.setTimeout(240_000);
  const office = await (await browser.newContext()).newPage();
  await signIn(office, "officer.lc@raiz.test");
  await placedChild(browser, office, CLEAN, true);
  await placedChild(browser, office, CHECK, false);
  await sql`update academic_year set rereg_opens = '2026-12-01', rereg_closes = '2028-03-31', rereg_opened_at = now()
    where id = ${year}`;
  await answer(browser, CLEAN, "Villa 40");
  await answer(browser, CHECK);

  await office.goto("/submissions");
  await office.getByRole("combobox", { name: "Year", exact: true }).selectOption({ label: "2028–2029" });
  await office.waitForURL(/year=2028-2029/);
  const tabs = office.getByRole("navigation", { name: "Forms" });
  await expect(tabs.getByRole("link", { name: /^Re-registration 2/ })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: /^New families 0/ })).toBeVisible();
  await expect(office.getByRole("columnheader", { name: "Next year" })).toBeVisible();

  const clean = office.getByRole("row").filter({ hasText: CLEAN.name });
  const check = office.getByRole("row").filter({ hasText: CHECK.name });
  await expect(clean).toContainText("Grade 4");
  await expect(clean).toContainText("Home");
  await expect(clean).toContainText("6,000");
  await expect(check).toContainText("Grade 4");
  await expect(check).toContainText("Nothing");
  await expect(check.getByRole("checkbox")).toBeDisabled();
  await expect(check).toContainText("Open: Photo missing");

  await office.setViewportSize({ width: 375, height: 800 });
  await office.reload();
  await fits(office);
  await office.setViewportSize({ width: 1280, height: 800 });

  await clean.getByRole("checkbox").check();
  await office.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(clean).toHaveCount(0);
  await expect(tabs.getByRole("link", { name: /^Re-registration 1/ })).toBeVisible();

  await check.getByRole("link", { name: CHECK.name, exact: true }).click();
  await office.getByRole("link", { name: "Fees", exact: true }).click();
  await office.getByRole("button", { name: "Approve" }).click();
  await expect(office.getByTestId("review-status")).toHaveText("Approved");

  await office.goto("/submissions?year=2028-2029");
  await expect(office.getByText("No new family's form is waiting for 2028–2029.")).toBeVisible();
});
