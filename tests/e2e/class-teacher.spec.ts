import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { PASSWORD, RUN, signIn, signOut } from "./helpers";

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
    const [s] = await tx`insert into student (admission_no, full_name, dob, gender, status, health_conditions)
      values (${ADMISSION_NO}, ${PUPIL}, '2015-03-04', 'girl', 'active', 'Asthma') returning id`;
    await tx`insert into guardian (student_id, relation, full_name, mobile)
      values (${s!.id}, 'father', 'Imran Example', '+971500000101')`;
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
    await tx`delete from fee_plan where id in (select fee_plan_id from enrolment where student_id in (${pupils}))`;
    await tx`delete from enrolment where student_id in (${pupils})`;
    await tx`delete from guardian where student_id in (${pupils})`;
    await tx`delete from student where full_name = ${PUPIL}`;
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
