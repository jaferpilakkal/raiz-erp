import { expect, test } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";
import { PASSWORD, RUN, signIn, signOut } from "./helpers";

// Stage 2 (T2, T3): the coordinator adds a teacher, opens the profile and takes them off the list.
const NAME = `Tariq Example ${RUN}`;
const EMAIL = `tariq-${RUN}@example.test`;
const RG = "11111111-1111-4111-8111-111111111111";

test.afterAll(async () => {
  const sql = postgres(process.env.DATABASE_URL!);
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`delete from teacher_remark where staff_id in (select id from staff_member where full_name = ${NAME})`;
    await tx`delete from staff_employment where staff_id in (select id from staff_member where full_name = ${NAME})`;
    await tx`delete from staff_member where full_name = ${NAME}`;
    const users = tx`select id from auth.users where email = ${EMAIL}`;
    await tx`delete from staff_access where user_id in (${users})`;
    await tx`delete from user_profile where user_id in (${users})`;
    await tx`delete from auth.users where email = ${EMAIL}`;
  });
  await sql.end();
});

test("a coordinator adds a teacher the other institution employs, then takes them off", async ({ page }) => {
  const sql = postgres(process.env.DATABASE_URL!);
  try {
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`; // HR's start is not part of this test
      const [{ id }] = await tx`insert into staff_member
        (full_name, email, dob, gender, nationality, mobile, emergency_mobile, bank, iban)
        values (${NAME}, ${EMAIL}, '1996-06-09', 'male', 'Indian', '+971500000002', '+971500000003', 'Example Bank',
          'AE070331234567890123456') returning id`;
      await tx`insert into staff_employment (staff_id, institution_id, joined_on) values (${id}, ${RG}, '2025-01-15')`;
    });
  } finally {
    await sql.end();
  }

  await signIn(page, "coordinator@raiz.test");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Teachers", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Teachers", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Add teacher" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Staff member").selectOption({ label: `${NAME}, Raiz Global` });
  await expect(dialog).toContainText("They have no login yet, so Raiz sends an invitation.");
  await dialog.getByLabel("Email").fill(EMAIL);
  await dialog.getByRole("button", { name: "Add teacher" }).click();
  await expect(dialog).toHaveCount(0);

  const row = page.getByTestId("teachers").getByRole("row").filter({ hasText: NAME });
  await expect(row).toContainText("Active");
  await row.getByRole("link", { name: NAME }).click();
  await expect(page.getByRole("heading", { name: NAME, level: 1 })).toBeVisible();
  await expect(page.getByText(EMAIL)).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Leave, / })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Appraisals" })).toBeVisible();

  // T3: an appreciation with a photo, put right behind the switch, then removed
  await page.getByRole("link", { name: "Add remark" }).click();
  const remark = page.getByRole("dialog");
  await expect(remark).toContainText("Tariq gets a bell and sees it on their page.");
  await expect(remark.getByLabel("Appreciation")).toBeChecked();
  await remark.getByLabel("Text").fill("Ran the science fair.");
  const jpg = await sharp({ create: { width: 8, height: 8, channels: 3, background: "white" } })
    .jpeg()
    .toBuffer();
  await remark.getByLabel("File").setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: jpg });
  await remark.getByRole("button", { name: "Save" }).click();
  await expect(remark).toHaveCount(0);
  const remarks = page.getByTestId("teacher-remarks");
  await expect(remarks).toContainText("Ran the science fair.");
  await expect(remarks).toContainText("Appreciation");
  await expect(remarks).toContainText(/, \d{1,2} [A-Z][a-z]{2} \d{4}/); // the writer's name, then the date
  await expect(remarks.getByRole("link", { name: "photo.jpg" })).toHaveAttribute(
    "href",
    /\/api\/teacher-files\/remark\//,
  );

  // T11: the teacher's own page lists it without the writer, under the leave list (the invitation's password is set here)
  const profile = page.url();
  await signOut(page);
  const db = postgres(process.env.DATABASE_URL!);
  await db`update auth.users set encrypted_password = extensions.crypt(${PASSWORD}, extensions.gen_salt('bf')),
    email_confirmed_at = now() where email = ${EMAIL}`;
  await db.end();
  await signIn(page, EMAIL);
  await page.goto("/my");
  const mine = page.getByTestId("my-remarks");
  await expect(mine).toContainText("Appreciation");
  await expect(mine).toContainText("Ran the science fair.");
  await expect(mine).toContainText(/\d{1,2} [A-Z][a-z]{2} \d{4}/);
  await expect(mine).not.toContainText("Coordinator");
  await expect(mine.getByRole("link", { name: "photo.jpg" })).toBeVisible();
  await expect(page.getByText("No leave this year.")).toBeVisible();
  await signOut(page);
  await signIn(page, "coordinator@raiz.test");
  await page.goto(profile);

  const unlock = async () => {
    await page.getByRole("switch", { name: "Unlock Remarks and appreciations" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Unlock" }).click();
  };
  await unlock();
  await page.getByLabel("Text").fill("Ran the science fair well.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(remarks).toContainText("Ran the science fair well.");
  await expect(remarks.getByRole("link", { name: "photo.jpg" })).toBeVisible();
  await unlock();
  await page.getByRole("checkbox", { name: /^Remove the remark of / }).check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("No remark yet.")).toBeVisible();

  await page.getByRole("button", { name: "Take off the list" }).click();
  const asked = page.getByRole("alertdialog");
  await expect(asked).toContainText(`Take ${NAME} off the teachers list?`);
  await asked.getByRole("button", { name: "Take off the list" }).click();
  await expect(page).toHaveURL(/\/teachers\?institution=/);
  await expect(page.getByRole("heading", { name: "Teachers", level: 1 })).toBeVisible();
  await expect(page.getByTestId("teachers").getByText(NAME)).toHaveCount(0);

  // without the Teacher role My page is as it was: no leave list, no remarks
  await signOut(page);
  await signIn(page, EMAIL);
  await page.goto("/my");
  await expect(page.getByRole("heading", { name: /^My leave, / })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Remarks about me" })).toHaveCount(0);
  await expect(page.getByText("No leave this year.")).toHaveCount(0);
});

// T4: the coordinator enters leave; a long leave of a class teacher asks for the acting teacher, both saved at once.
test.describe("teachers' leave", () => {
  const CLASS_TEACHER = `Class Example ${RUN}`;
  const ACTING = `Acting Example ${RUN}`;
  const DIVISION = `E${String(RUN).slice(-5)}`;
  const RLC = "22222222-2222-4222-8222-222222222222"; // the seeded coordinator's own
  const run = async (fn: (sql: postgres.Sql) => Promise<unknown>) => {
    const sql = postgres(process.env.DATABASE_URL!);
    try {
      await fn(sql);
    } finally {
      await sql.end();
    }
  };

  test.beforeAll(() =>
    run((sql) =>
      sql.begin(async (tx) => {
        await tx`set local session_replication_role = replica`; // HR's start and the roles are not part of this test
        const people: string[] = [];
        for (const [name, i] of [
          [CLASS_TEACHER, 4],
          [ACTING, 5],
        ] as const) {
          const userId = crypto.randomUUID();
          await tx`insert into auth.users (id, email, aud, role) values (${userId}, ${`${userId}@example.test`}, 'authenticated', 'authenticated')`;
          await tx`insert into user_profile (user_id, full_name) values (${userId}, ${name})`;
          const [{ id }] = await tx`insert into staff_member
            (full_name, user_id, dob, gender, nationality, mobile, emergency_mobile, bank, iban)
            values (${name}, ${userId}, '1996-06-09', 'female', 'Indian', ${`+97150000000${i}`}, '+971500000003',
              'Example Bank', 'AE070331234567890123456') returning id`;
          await tx`insert into staff_employment (staff_id, institution_id, joined_on) values (${id}, ${RLC}, '2025-01-15')`;
          await tx`insert into staff_access (user_id, institution_id, role) values (${userId}, ${RLC}, 'teacher')`;
          people.push(id);
        }
        await tx`insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity, class_teacher_id, class_teacher_since)
          select ${RLC}, y.id, g.program_id, g.id, ${DIVISION}, 20, ${people[0]}, current_date
          from academic_year y, grade g where y.institution_id = ${RLC} and g.institution_id = ${RLC}
            and current_date between y.start_date and y.end_date limit 1`;
      }),
    ),
  );

  test.afterAll(() =>
    run((sql) =>
      sql.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        const staff = tx`select id from staff_member where full_name in (${CLASS_TEACHER}, ${ACTING})`;
        const users = tx`select user_id from staff_member where full_name in (${CLASS_TEACHER}, ${ACTING})`;
        await tx`delete from acting_class_teacher where staff_id in (${staff})`;
        await tx`delete from division where name = ${DIVISION}`;
        await tx`delete from staff_leave where employment_id in (select id from staff_employment where staff_id in (${staff}))`;
        await tx`delete from staff_access where user_id in (${users})`;
        await tx`delete from user_profile where user_id in (${users})`;
        await tx`delete from auth.users where id in (${users})`;
        await tx`delete from staff_employment where staff_id in (${staff})`;
        await tx`delete from staff_member where full_name in (${CLASS_TEACHER}, ${ACTING})`;
      }),
    ),
  );

  test("a long leave of a class teacher asks for the acting teacher and saves both", async ({ page }) => {
    await signIn(page, "coordinator@raiz.test");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Teachers' leave" }).click();
    await expect(page.getByRole("heading", { name: "Teachers' leave", level: 1 })).toBeVisible();
    await expect(page.getByText(/^From [A-Z][a-z]+ \d{4}$/)).toBeVisible();
    await page.getByRole("link", { name: "Add leave" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Teacher").first().selectOption({ label: CLASS_TEACHER });
    await expect(dialog.getByLabel(/Acting class teacher/)).toHaveCount(0);
    await dialog.getByLabel("Long leave").check();
    const acting = dialog.getByLabel(/^Acting class teacher of /);
    await expect(dialog).toContainText(DIVISION);
    await acting.selectOption({ label: ACTING });
    // two weeks, so it has a working day whatever the weekday
    const to = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
    await dialog.getByLabel("To").fill(to);
    await dialog.getByRole("button", { name: "Save leave" }).click();
    await expect(dialog).toHaveCount(0);

    const row = page.getByTestId("teacher-leaves").getByRole("row").filter({ hasText: CLASS_TEACHER });
    await expect(row).toContainText("Long leave");
    await expect(row).toContainText("To verify");
    await run(async (sql) => {
      const [place] = await sql`select s.full_name from acting_class_teacher a join staff_member s on s.id = a.staff_id
        join division d on d.id = a.division_id where d.name = ${DIVISION} and a.ended_at is null`;
      expect(place?.full_name).toBe(ACTING);
    });

    // T3 opens the same window with the teacher chosen
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Teachers", exact: true }).click();
    await page.getByTestId("teachers").getByRole("link", { name: CLASS_TEACHER }).click();
    await expect(page.getByRole("heading", { name: CLASS_TEACHER, level: 1 })).toBeVisible();
    await expect(page.getByText("On long leave")).toBeVisible();
    await page.getByRole("link", { name: "Add leave" }).click();
    await expect(page.getByRole("dialog").getByLabel("Teacher").first()).toHaveValue(/.+/);
  });
});
