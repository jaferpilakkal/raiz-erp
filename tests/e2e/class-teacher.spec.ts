import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import postgres from "postgres";
import { PASSWORD, RUN, signIn, signOut, unlock } from "./helpers";

// Stage 2 (T6): a class teacher signs in, lands on their class and sees its students, on a laptop and on a phone.
const TEACHER = `Noor Example ${RUN}`;
const SPARE = `Spare Example ${RUN}`;
const PUPIL = `Aisha Example ${RUN}`;
const ADMISSION_NO = `CLASS-${RUN}`.toUpperCase();
const DIVISION = `C${String(RUN).slice(-5)}`;
const RLC = "22222222-2222-4222-8222-222222222222";
const email = (name: string) => `${name.toLowerCase().replaceAll(" ", "-")}@example.test`;

async function run(fn: (tx: postgres.TransactionSql) => Promise<unknown>) {
  const sql = postgres(process.env.DATABASE_URL!);
  try {
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`; // HR's start, approval and fees are not part of this test
      await fn(tx);
    });
  } finally {
    await sql.end();
  }
}

test.beforeAll(() =>
  run(async (tx) => {
    const people: string[] = [];
    for (const [name, i] of [
      [TEACHER, 6],
      [SPARE, 7],
    ] as const) {
      const userId = crypto.randomUUID();
      // a login as the seed makes one, so it can sign in
      await tx`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
          raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
          email_change, email_change_token_new)
        values ('00000000-0000-0000-0000-000000000000', ${userId}, 'authenticated', 'authenticated', ${email(name)},
          extensions.crypt(${PASSWORD}, extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')`;
      await tx`insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
        values (gen_random_uuid(), ${userId}, ${userId}, ${tx.json({ sub: userId, email: email(name) })}, 'email', now(), now(), now())`;
      await tx`insert into user_profile (user_id, full_name) values (${userId}, ${name})`;
      const [{ id }] = await tx`insert into staff_member
        (full_name, user_id, email, dob, gender, nationality, mobile, emergency_mobile, bank, iban)
        values (${name}, ${userId}, ${email(name)}, '1996-06-09', 'female', 'Indian', ${`+97150000000${i}`},
          '+971500000003', 'Example Bank', 'AE070331234567890123456') returning id`;
      await tx`insert into staff_employment (staff_id, institution_id, joined_on) values (${id}, ${RLC}, '2025-01-15')`;
      await tx`insert into staff_access (user_id, institution_id, role) values (${userId}, ${RLC}, 'teacher')`;
      people.push(id);
    }
    const [d] = await tx`insert into division
        (institution_id, academic_year_id, program_id, grade_id, name, capacity, class_teacher_id, class_teacher_since)
      select ${RLC}, y.id, g.program_id, g.id, ${DIVISION}, 20, ${people[0]}, current_date
      from academic_year y, grade g where y.institution_id = ${RLC} and g.institution_id = ${RLC}
        and current_date between y.start_date and y.end_date limit 1
      returning id, academic_year_id, program_id, grade_id`;
    const [fam] = await tx`insert into family default values returning id`;
    const [s] =
      await tx`insert into student (family_id, admission_no, full_name, dob, gender, status, health_conditions)
      values (${fam!.id}, ${ADMISSION_NO}, ${PUPIL}, '2015-03-04', 'girl', 'active', 'Asthma') returning id`;
    await tx`insert into guardian (family_id, relation, full_name, mobile)
      values (${fam!.id}, 'father', 'Imran Example', '+971500000101')`;
    const [plan] = await tx`insert into fee_plan (institution_id, academic_year_id, grade_id, admission_type)
      values (${RLC}, ${d!.academic_year_id}, ${d!.grade_id}, 'new') returning id`;
    await tx`insert into enrolment
        (student_id, institution_id, academic_year_id, program_id, grade_id, division_id, fee_plan_id, status)
      values (${s!.id}, ${RLC}, ${d!.academic_year_id}, ${d!.program_id}, ${d!.grade_id}, ${d!.id}, ${plan!.id}, 'enrolled')`;
  }),
);

test.afterAll(() =>
  run(async (tx) => {
    const staff = tx`select id from staff_member where full_name in (${TEACHER}, ${SPARE})`;
    const users = tx`select id from auth.users where email in (${email(TEACHER)}, ${email(SPARE)})`;
    const pupils = tx`select id from student where full_name = ${PUPIL}`;
    const enrolments = tx`select id from enrolment where student_id in (${pupils})`;
    await tx`delete from student_absence where enrolment_id in (${enrolments})`;
    await tx`delete from report_card where enrolment_id in (${enrolments})`;
    await tx`delete from division_timetable where division_id in (select id from division where name = ${DIVISION})`;
    await tx`delete from unlock_event where record_id in (${enrolments})`;
    await tx`delete from fee_plan where id in (select fee_plan_id from enrolment where student_id in (${pupils}))`;
    await tx`delete from enrolment where student_id in (${pupils})`;
    await tx`delete from student where full_name = ${PUPIL}`;
    await tx`delete from guardian where family_id not in (select family_id from student)`;
    await tx`delete from family_link where family_id not in (select family_id from student)`;
    await tx`delete from family_login where family_id not in (select family_id from student)`;
    await tx`delete from family where id not in (select family_id from student)`;
    await tx`delete from division where name = ${DIVISION}`;
    await tx`delete from staff_employment where staff_id in (${staff})`;
    await tx`delete from staff_member where full_name in (${TEACHER}, ${SPARE})`;
    await tx`delete from staff_access where user_id in (${users})`;
    await tx`delete from user_profile where user_id in (${users})`;
    await tx`delete from auth.identities where user_id in (${users})`;
    await tx`delete from auth.users where id in (${users})`;
  }),
);

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("a class teacher lands on their class and sees its students, on a phone too", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, email(TEACHER));
  await expect(page).toHaveURL(/\/class\/[0-9a-f-]{36}$/);
  const address = page.url();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(DIVISION);
  await expect(page.getByText("1 student", { exact: true })).toBeVisible();
  await expect(page.getByText(`Class teacher ${TEACHER}`)).toBeVisible();
  const row = page.getByTestId("class-students").getByRole("row").filter({ hasText: PUPIL });
  for (const text of [ADMISSION_NO, "Imran Example", "Asthma"]) await expect(row).toContainText(text);
  await expect(row.getByRole("link", { name: PUPIL })).toHaveAttribute("href", /\/class\/.+\/students\/.+/);
  await expect(row.locator('a[href="tel:+971500000101"]')).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(row).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  await signOut(page);
  await signIn(page, email(SPARE));
  await expect(page.getByRole("heading", { name: "My page", level: 1 })).toBeVisible();
  await page.goto(address);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

/** Today in the UAE; on a weekend, which no absence can be recorded for, the Friday before. */
function schoolDay() {
  const at = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date())}T00:00:00Z`);
  const today = at.getUTCDay() % 6 !== 0;
  while (at.getUTCDay() % 6 === 0) at.setUTCDate(at.getUTCDate() - 1);
  return { day: at.toISOString().slice(0, 10), today };
}

test("a class teacher records an absence, and removes it behind the switch", async ({ page }) => {
  const { day, today } = schoolDay();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, email(TEACHER));
  const address = page.url();
  await page.getByRole("link", { name: "Record absence" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Raiz emails the parent.");
  await dialog.getByLabel("Date").fill(day);
  await dialog.getByLabel(PUPIL).check();
  await dialog.getByLabel("Reason").fill("Fever");
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  if (today) {
    const listed = page.getByTestId("class-absences").getByRole("row").filter({ hasText: PUPIL });
    for (const text of ["Full day", "Fever", "None", "No email on file"]) await expect(listed).toContainText(text);
  }
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(address);
  const row = page.getByTestId("class-students").getByRole("row").filter({ hasText: PUPIL });
  await expect(row.getByRole("cell").nth(4)).toHaveText("1");
  await expect(row.getByRole("cell").nth(5)).toHaveText(today ? "Away today" : "Asthma");
  await expect(page.getByTestId("figure-away").locator("[data-value]")).toHaveText(today ? "1" : "0");

  await row.getByRole("link", { name: PUPIL }).click();
  const list = page.getByTestId("student-absences");
  await expect(list.getByRole("row").filter({ hasText: "Fever" })).toContainText("None");
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  const title = await page.getByRole("heading", { name: /^Absences, April \d{4} to March \d{4}$/ }).textContent();
  await unlock(page, title!);
  await page.getByRole("checkbox", { name: /^Remove the absence of / }).check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("No day away this year.")).toBeVisible();
});

test("a class teacher uploads a report card and the timetable, and replaces the card", async ({ page }) => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const buffer = Buffer.from(await doc.save());
  const upload = async (name: string) => {
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("File").setInputFiles({ name, mimeType: "application/pdf", buffer });
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toHaveCount(0);
  };

  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, email(TEACHER));
  const address = page.url();
  await expect(page.getByTestId("figure-report-cards").locator("[data-value]")).toContainText("0 of 1");
  await page.getByRole("link", { name: "Timetable", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Report cards", level: 1 })).toBeVisible();

  const row = page.getByTestId("class-report-cards").getByRole("row").filter({ hasText: PUPIL });
  await page.getByRole("link", { name: `Upload the report card of ${PUPIL}` }).click();
  // too large is said at once, and nothing is sent
  const field = page.getByRole("dialog").getByLabel("File");
  await field.setInputFiles({ name: "big.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(6 * 1024 * 1024) });
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  expect(await field.evaluate((e: HTMLInputElement) => e.validationMessage)).toContain("larger than 2 MB");
  await upload("first.pdf");
  await expect(row.getByRole("link", { name: "first.pdf" })).toBeVisible();
  await page.getByRole("link", { name: "Upload the timetable" }).click();
  await upload("timetable.pdf");
  await expect(page.getByTestId("class-timetable").getByRole("link", { name: "timetable.pdf" })).toBeVisible();

  await page.setViewportSize({ width: 375, height: 812 });
  const replace = page.getByRole("link", { name: `Replace the report card of ${PUPIL}` });
  await expect(replace).toBeInViewport();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await replace.click();
  await upload("second.pdf");
  await expect(row.getByRole("link", { name: "second.pdf" })).toBeVisible();
  await expect(row.getByRole("link", { name: "first.pdf" })).toHaveCount(0);
  // on a phone the entry opens the student wherever it is pressed, and the file only on its own name
  await row.getByRole("link", { name: "second.pdf" }).click({ trial: true });
  await row.locator('[data-label="Uploaded"]').click({ force: true });
  await expect(page).toHaveURL(/\/students\//);
  await page.goBack();
  await row.getByRole("link", { name: PUPIL, exact: true }).click();
  await expect(page).toHaveURL(/\/students\//);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(address);
  await expect(page.getByTestId("figure-report-cards").locator("[data-value]")).toContainText("1 of 1");
  await expect(page.getByRole("link", { name: "Timetable", exact: true })).toHaveAttribute("target", "_blank");
  await page.getByTestId("class-students").getByRole("link", { name: PUPIL }).click();
  await expect(page.getByTestId("student-report-cards").getByRole("link", { name: /^Open/ })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
