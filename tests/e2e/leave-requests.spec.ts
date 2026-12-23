import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { PASSWORD, RUN, signIn } from "./helpers";

// Stage 2 (T8): a class teacher approves one leave request and rejects another, on a laptop and on a phone.
const TEACHER = `Huda Example ${RUN}`;
const AWAY = `Layla Example ${RUN}`;
const ILL = `Hamdan Example ${RUN}`;
const DIVISION = `L${String(RUN).slice(-5)}`;
const RLC = "22222222-2222-4222-8222-222222222222";
const EMAIL = `huda-example-${RUN}@example.test`;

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
    const userId = crypto.randomUUID();
    // a login as the seed makes one, so it can sign in
    await tx`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
        email_change, email_change_token_new)
      values ('00000000-0000-0000-0000-000000000000', ${userId}, 'authenticated', 'authenticated', ${EMAIL},
        extensions.crypt(${PASSWORD}, extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')`;
    await tx`insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), ${userId}, ${userId}, ${tx.json({ sub: userId, email: EMAIL })}, 'email', now(), now(), now())`;
    await tx`insert into user_profile (user_id, full_name) values (${userId}, ${TEACHER})`;
    const [{ id: teacher }] = await tx`insert into staff_member
      (full_name, user_id, email, dob, gender, nationality, mobile, emergency_mobile, bank, iban)
      values (${TEACHER}, ${userId}, ${EMAIL}, '1996-06-09', 'female', 'Indian', '+971500000008',
        '+971500000003', 'Example Bank', 'AE070331234567890123456') returning id`;
    await tx`insert into staff_employment (staff_id, institution_id, joined_on) values (${teacher}, ${RLC}, '2025-01-15')`;
    await tx`insert into staff_access (user_id, institution_id, role) values (${userId}, ${RLC}, 'teacher')`;
    const [d] = await tx`insert into division
        (institution_id, academic_year_id, program_id, grade_id, name, capacity, class_teacher_id, class_teacher_since)
      select ${RLC}, y.id, g.program_id, g.id, ${DIVISION}, 20, ${teacher}, current_date
      from academic_year y, grade g where y.institution_id = ${RLC} and g.institution_id = ${RLC}
        and current_date between y.start_date and y.end_date limit 1
      returning id, academic_year_id, program_id, grade_id`;
    for (const [name, reason, daysAgo] of [
      [AWAY, "Family travel", 14],
      [ILL, "Fever", 7],
    ] as const) {
      const [fam] = await tx`insert into family default values returning id`;
      const [s] = await tx`insert into student (family_id, admission_no, full_name, dob, gender, status)
        values (${fam!.id}, ${`${name.split(" ")[0]}-${RUN}`.toUpperCase()}, ${name}, '2015-03-04', 'girl', 'active') returning id`;
      const [plan] = await tx`insert into fee_plan (institution_id, academic_year_id, grade_id, admission_type)
        values (${RLC}, ${d!.academic_year_id}, ${d!.grade_id}, 'new') returning id`;
      const [e] = await tx`insert into enrolment
          (student_id, institution_id, academic_year_id, program_id, grade_id, division_id, fee_plan_id, status)
        values (${s!.id}, ${RLC}, ${d!.academic_year_id}, ${d!.program_id}, ${d!.grade_id}, ${d!.id}, ${plan!.id},
          'enrolled') returning id`;
      // the Monday to Friday of an earlier week; the parent's screen that would send it is stage 4's
      await tx`insert into leave_request
          (enrolment_id, institution_id, academic_year_id, from_date, to_date, reason, asked_by, asked_at)
        select ${e!.id}, ${RLC}, ${d!.academic_year_id}, m, m + 4, ${reason}, ${userId},
          now() - make_interval(days => ${daysAgo})
        from (select date_trunc('week', current_date - ${daysAgo}::int)::date as m) w`;
    }
  }),
);

test.afterAll(() =>
  run(async (tx) => {
    const staff = tx`select id from staff_member where full_name = ${TEACHER}`;
    const users = tx`select id from auth.users where email = ${EMAIL}`;
    const pupils = tx`select id from student where full_name in (${AWAY}, ${ILL})`;
    const enrolments = tx`select id from enrolment where student_id in (${pupils})`;
    await tx`delete from student_absence where enrolment_id in (${enrolments})`;
    await tx`delete from leave_request where enrolment_id in (${enrolments})`;
    await tx`delete from email_send where enrolment_id in (${enrolments})`;
    await tx`delete from fee_plan where id in (select fee_plan_id from enrolment where student_id in (${pupils}))`;
    await tx`delete from enrolment where student_id in (${pupils})`;
    await tx`delete from student where full_name in (${AWAY}, ${ILL})`;
    await tx`delete from guardian where family_id not in (select family_id from student)`;
    await tx`delete from family_link where family_id not in (select family_id from student)`;
    await tx`delete from family_login where family_id not in (select family_id from student)`;
    await tx`delete from family where id not in (select family_id from student)`;
    await tx`delete from division where name = ${DIVISION}`;
    await tx`delete from staff_employment where staff_id in (${staff})`;
    await tx`delete from staff_member where full_name = ${TEACHER}`;
    await tx`delete from staff_access where user_id in (${users})`;
    await tx`delete from user_profile where user_id in (${users})`;
    await tx`delete from auth.identities where user_id in (${users})`;
    await tx`delete from auth.users where id in (${users})`;
  }),
);

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("a class teacher approves one leave request and rejects another", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, EMAIL);
  await expect(page).toHaveURL(/\/class\/[0-9a-f-]{36}$/);
  const link = page.getByRole("link", { name: /^Leave requests/ }).first();
  await expect(link).toContainText("2");
  await link.click();
  await expect(page.getByRole("heading", { name: "Leave requests", level: 1 })).toBeVisible();
  const rows = page.getByTestId("leave-requests").getByRole("row");
  const away = rows.filter({ hasText: AWAY });
  const ill = rows.filter({ hasText: ILL });
  await expect(away).toContainText("Family travel");
  await expect(ill).toContainText("Fever");

  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(away).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  // both answers are in sight without scrolling the table sideways
  await expect(page.getByRole("button", { name: "Approve" }).first()).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("link", { name: `Reject the request of ${ILL}` })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1440, height: 900 });

  await away.getByRole("button", { name: "Approve" }).click();
  await expect(away).toHaveCount(0);

  await ill.getByRole("link", { name: `Reject the request of ${ILL}` }).click();
  const window = page.getByRole("dialog", { name: `Reject ${ILL}’s request?` });
  await window.getByLabel("Reason for the parent").fill("The science test is that week.");
  await window.getByRole("button", { name: "Reject request" }).click();
  await expect(window).toHaveCount(0);
  await expect(page.getByText("No leave request is waiting.")).toBeVisible();

  await page.getByRole("link", { name: "Answered" }).click();
  await expect(away).toContainText("Approved");
  await expect(ill).toContainText("Rejected");
  await expect(ill).toContainText("The science test is that week.");
});
