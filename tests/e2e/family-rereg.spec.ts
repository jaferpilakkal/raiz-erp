import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { confirmFromList, fillForm, PASSWORD, RUN, sendForm, signIn } from "./helpers";

// Stage 5, tasks 4.1 and 4.2 (Y3, Y4): a parent re-registers one child on a phone, then says they are not coming back.
const RLC = "22222222-2222-4222-8222-222222222222";
const FIRST = `Zed${RUN}`;
const STUDENT = `${FIRST} Fictional`;
const EMAIL = `rereg-${RUN}@example.com`;
const sql = postgres(process.env.DATABASE_URL!);
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
}).auth.admin;
let year = "";
let userId = "";
let familyId = "";

// the seed ends at 2027–2028, so the year asked about is this spec's own, priced and gone again with everything of it
test.beforeAll(async () => {
  const [made] = await sql`insert into academic_year (institution_id, label, start_date, end_date, term_months)
    values (${RLC}, '2028-2029', '2028-04-01', '2029-03-31', '{7,480,3584}') returning id`;
  year = made!.id;
  await sql`insert into tuition_rate (institution_id, academic_year_id, program_id, grade_id, annual_new, annual_rereg)
    select institution_id, ${year}, program_id, id, 6500, 6000 from grade
    where institution_id = ${RLC} and name = 'GRADE-4'`;
  await sql`insert into transport_rate (institution_id, academic_year_id, area_id, monthly_fee)
    select institution_id, ${year}, id, 330 from area where institution_id = ${RLC} and name = 'Baniyas'`;
});
test.afterAll(async () => {
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`delete from re_registration where academic_year_id = ${year}`;
    await tx`delete from application where academic_year_id = ${year}`;
    await tx`delete from tuition_rate where academic_year_id = ${year}`;
    await tx`delete from transport_rate where academic_year_id = ${year}`;
    await tx`delete from academic_year where id = ${year}`;
    if (familyId) {
      await tx`delete from email_send where family_id = ${familyId}`;
      await tx`delete from family_link where family_id = ${familyId}`;
      await tx`delete from family_login where family_id = ${familyId}`;
    }
    if (userId) await tx`delete from auth.users where id = ${userId}`;
  });
  await sql.end();
});

const fits = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test("a parent re-registers a child and then answers that they are not coming back", async ({ browser }) => {
  test.setTimeout(180_000);

  // a child with a place of this year, and a login for the parent
  const applicant = await (
    await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `e2e-rereg-${RUN}-form` } })
  ).newPage();
  await applicant.goto("/apply");
  await fillForm(applicant, STUDENT, "Raiz Learning Centre");
  await applicant.getByLabel("Email ID").first().fill(EMAIL);
  await sendForm(applicant);
  await expect(applicant.getByTestId("reference")).toBeVisible();
  const office = await (await browser.newContext()).newPage();
  await signIn(office, "officer.lc@raiz.test");
  await confirmFromList(office, STUDENT);
  await office.getByRole("button", { name: "Approve" }).click();
  await expect(office.getByTestId("review-status")).toHaveText("Approved");

  const [child] = await sql`select e.id, e.student_id, s.family_id from enrolment e
    join student s on s.id = e.student_id where s.full_name = ${STUDENT}`;
  familyId = child!.family_id;
  const { data, error } = await admin.createUser({
    email: `family-${familyId}@parents.raiz.invalid`,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error) throw error;
  userId = data.user.id;
  await sql`insert into family_login (family_id, user_id, password_set_at) values (${familyId}, ${userId}, now())
    on conflict (family_id) do update set user_id = excluded.user_id, password_set_at = now(), closed_at = null`;

  // the window is open and the child asked, as the daily run leaves them
  await sql`update academic_year set rereg_opens = '2026-12-01', rereg_closes = '2028-03-31', rereg_opened_at = now()
    where id = ${year}`;
  await sql`insert into re_registration (student_id, academic_year_id, institution_id, enrolment_id, asked_at)
    values (${child!.student_id}, ${year}, ${RLC}, ${child!.id}, now())`;

  const parent = await (
    await browser.newContext({
      viewport: { width: 375, height: 812 },
      extraHTTPHeaders: { "x-forwarded-for": `e2e-rereg-${RUN}-parent` },
    })
  ).newPage();
  await parent.goto("/family/sign-in");
  await parent.getByLabel("Email").fill(EMAIL);
  await parent.getByLabel("Password").fill(PASSWORD);
  await parent.getByRole("button", { name: "Sign in" }).click();
  await expect(parent).toHaveURL(/\/family$/);
  await expect(parent.getByText("Next school year: please answer by")).toBeVisible();
  const card = parent.getByTestId("next-year");
  await expect(card).toContainText(STUDENT);
  await fits(parent);

  await card.getByRole("link", { name: `Re-register ${FIRST}` }).click();
  await expect(parent.getByRole("heading", { name: `${FIRST}, next school year`, level: 1 })).toBeVisible();
  await fits(parent);
  await parent.getByRole("button", { name: "Change Home" }).click();
  const change = parent.getByRole("dialog", { name: "Change: Home and Transport" });
  await change.getByLabel("Address").fill("Villa 40");
  await fits(parent);
  await change.getByRole("button", { name: "Save" }).click();
  await expect(change).toBeHidden();
  await expect(parent.getByRole("row").filter({ hasText: "The year" })).toContainText("6,000");
  await parent.getByRole("button", { name: `Re-register ${FIRST}` }).click();

  await expect(parent).toHaveURL(/\/family$/);
  await expect(card).toContainText("Sent, waiting for the school");
  await fits(parent);

  // the coordinator marks the child meanwhile, and the form that waits goes with it (Y2)
  const coordinator = await (await browser.newContext()).newPage();
  await signIn(coordinator, "coordinator@raiz.test");
  await coordinator.goto("/re-registration/grades");
  const row = coordinator.getByRole("row").filter({ hasText: STUDENT });
  await expect(row).toContainText("Re-registered");
  await row.getByRole("link", { name: "Stays", exact: true }).click();
  await coordinator.getByRole("dialog").getByRole("button", { name: "Stays in Grade 3" }).click();
  await expect(row).toContainText("Grade 3 again");
  await parent.reload();
  await expect(card).toContainText("next year Grade 3 again");

  await card.getByRole("link", { name: `${FIRST} is not coming back` }).click();
  const leaving = parent.getByRole("dialog", { name: `${FIRST} is not coming back?` });
  await leaving.getByLabel("Reason").fill("We are moving to another city.");
  await expect(leaving).toContainText("Fees and documents stay open until nothing is owed.");
  await fits(parent);
  await leaving.getByRole("button", { name: "Send" }).click();
  await expect(leaving).toBeHidden();
  await expect(card).toContainText("Not coming back");
  await fits(parent);
});
