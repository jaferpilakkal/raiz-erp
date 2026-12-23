import { expect, test } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";
import { PASSWORD, RUN, signIn, unlock } from "./helpers";

// Stage 2 (T7): a class teacher opens a child of their class, and writes, corrects and removes an appreciation.
const EMAIL = `noor-${RUN}@example.test`;
const TEACHER = `Noor Example ${RUN}`;
const CHILD = `Aisha Example ${RUN}`;
const NO = `T7-${RUN}`.toUpperCase();
const DIVISION = `S${RUN.slice(-5)}`;
const RLC = "22222222-2222-4222-8222-222222222222";
let path = "";

async function run(fn: (tx: postgres.TransactionSql) => Promise<unknown>) {
  const sql = postgres(process.env.DATABASE_URL!);
  try {
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`; // HR's start and admission are not part of this test
      await fn(tx);
    });
  } finally {
    await sql.end();
  }
}

test.beforeAll(() =>
  run(async (tx) => {
    const userId = crypto.randomUUID();
    await tx`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
      email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', ${userId}, 'authenticated', 'authenticated', ${EMAIL},
        extensions.crypt(${PASSWORD}, extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')`;
    await tx`insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (${userId}, ${userId}, ${tx.json({ sub: userId, email: EMAIL })}, 'email', now(), now(), now())`;
    await tx`insert into user_profile (user_id, full_name) values (${userId}, ${TEACHER})`;
    const [{ id: person }] =
      await tx`insert into staff_member (full_name, user_id) values (${TEACHER}, ${userId}) returning id`;
    await tx`insert into staff_employment (staff_id, institution_id) values (${person}, ${RLC})`;
    await tx`insert into staff_access (user_id, institution_id, role) values (${userId}, ${RLC}, 'teacher')`;
    const [d] =
      await tx`insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity, class_teacher_id, class_teacher_since)
      select ${RLC}, y.id, g.program_id, g.id, ${DIVISION}, 20, ${person}, current_date
      from academic_year y, grade g where y.institution_id = ${RLC} and g.institution_id = ${RLC}
        and current_date between y.start_date and y.end_date
      limit 1 returning id, academic_year_id, grade_id, program_id`;
    const [{ id: family }] = await tx`insert into family default values returning id`;
    const [{ id: student }] =
      await tx`insert into student (family_id, admission_no, full_name, dob, gender, status, health_allergies)
      values (${family}, ${NO}, ${CHILD}, '2020-06-11', 'girl', 'active', 'Peanuts') returning id`;
    await tx`insert into guardian (family_id, relation, full_name, mobile)
      values (${family}, 'father', 'Imran Example', '+971500000101')`;
    const [{ id: plan }] = await tx`insert into fee_plan (institution_id, academic_year_id, grade_id, admission_type)
      values (${RLC}, ${d.academic_year_id}, ${d.grade_id}, 'new') returning id`;
    const [{ id: enrolment }] =
      await tx`insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, status, division_id, fee_plan_id)
      values (${student}, ${d.academic_year_id}, ${RLC}, ${d.program_id}, ${d.grade_id}, 'enrolled', ${d.id}, ${plan}) returning id`;
    path = `/class/${d.id}/students/${enrolment}`;
  }),
);

test.afterAll(() =>
  run(async (tx) => {
    const student = tx`select id from student where admission_no = ${NO}`;
    const enrolments = tx`select id from enrolment where student_id in (${student})`;
    const plans = await tx`select fee_plan_id from enrolment where student_id in (${student})`;
    await tx`delete from student_remark where enrolment_id in (${enrolments})`;
    await tx`delete from unlock_event where record_id in (${enrolments})`;
    await tx`delete from enrolment where student_id in (${student})`;
    for (const p of plans) await tx`delete from fee_plan where id = ${p.fee_plan_id}`;
    await tx`delete from student where admission_no = ${NO}`;
    await tx`delete from guardian where family_id not in (select family_id from student)`;
    await tx`delete from family_link where family_id not in (select family_id from student)`;
    await tx`delete from family_login where family_id not in (select family_id from student)`;
    await tx`delete from family where id not in (select family_id from student)`;
    await tx`delete from division where name = ${DIVISION}`;
    const users = tx`select id from auth.users where email = ${EMAIL}`;
    await tx`delete from staff_access where user_id in (${users})`;
    await tx`delete from user_profile where user_id in (${users})`;
    await tx`delete from staff_employment where staff_id in (select id from staff_member where full_name = ${TEACHER})`;
    await tx`delete from staff_member where full_name = ${TEACHER}`;
    await tx`delete from auth.identities where user_id in (${users})`;
    await tx`delete from auth.users where email = ${EMAIL}`;
  }),
);

test("a class teacher reads a child and keeps an appreciation about them", async ({ page }) => {
  await signIn(page, EMAIL);
  await page.goto(path);
  await expect(page.getByRole("heading", { name: CHILD, level: 1 })).toBeVisible();
  await expect(page.getByText("Girl, born 11 Jun 2020")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Parents" })).toBeVisible();
  await expect(page.getByText("Imran Example, +971 50 000 0101")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Health" })).toBeVisible();
  await expect(page.getByText("Peanuts")).toBeVisible();
  await expect(page.getByText("Kept by the office.")).toBeVisible();

  await page.getByRole("link", { name: "Add remark" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Aisha’s parent sees this at once in their login.");
  await dialog.getByLabel("Text").fill("Read a whole story to the class.");
  const jpg = await sharp({ create: { width: 8, height: 8, channels: 3, background: "white" } })
    .jpeg()
    .toBuffer();
  await dialog.getByLabel("File").setInputFiles({ name: "story.jpg", mimeType: "image/jpeg", buffer: jpg });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  const remarks = page.getByTestId("student-remarks");
  await expect(remarks).toContainText("Read a whole story to the class.");
  await expect(remarks).toContainText(TEACHER);
  await expect(remarks.getByRole("link", { name: "story.jpg" })).toHaveAttribute(
    "href",
    /\/api\/teacher-files\/student-remark\//,
  );

  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await unlock(page, "Remarks and appreciations");
  await page.getByLabel("Text").fill("Read a long story to the class.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(remarks).toContainText("Read a long story to the class.");
  await unlock(page, "Remarks and appreciations");
  await page.getByRole("checkbox", { name: /^Remove the remark of / }).check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("No remark yet.")).toBeVisible();
});
