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

// T5 and T11: the coordinator posts circulars; a teacher sees New on My page until opening it.
test.describe("circulars", () => {
  const SPORTS = `Sports day ${RUN}`;
  const MEETING = `Staff meeting ${RUN}`;
  const READER = `Reader Example ${RUN}`;
  const READER_EMAIL = `reader-${RUN}@example.test`;
  const RLC = "22222222-2222-4222-8222-222222222222"; // the seeded coordinator's own
  const run = async (fn: (tx: postgres.TransactionSql) => Promise<void>) => {
    const sql = postgres(process.env.DATABASE_URL!);
    try {
      await sql.begin(async (tx) => {
        await tx`set local session_replication_role = replica`; // HR's start is not part of this test
        await fn(tx);
      });
    } finally {
      await sql.end();
    }
  };

  test.beforeAll(() =>
    run(async (tx) => {
      const userId = crypto.randomUUID();
      await tx`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
          raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
          email_change, email_change_token_new)
        values ('00000000-0000-0000-0000-000000000000', ${userId}, 'authenticated', 'authenticated', ${READER_EMAIL},
          extensions.crypt(${PASSWORD}, extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')`;
      await tx`insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
        values (gen_random_uuid(), ${userId}, ${userId}, 'email',
          ${tx.json({ sub: userId, email: READER_EMAIL, email_verified: true })}, now(), now())`;
      await tx`insert into user_profile (user_id, full_name) values (${userId}, ${READER})`;
      const [{ id }] = await tx`insert into staff_member
        (full_name, user_id, dob, gender, nationality, mobile, emergency_mobile, bank, iban)
        values (${READER}, ${userId}, '1996-06-09', 'female', 'Indian', '+971500000006', '+971500000003',
          'Example Bank', 'AE070331234567890123456') returning id`;
      await tx`insert into staff_employment (staff_id, institution_id, joined_on) values (${id}, ${RLC}, '2025-01-15')`;
      await tx`insert into staff_access (user_id, institution_id, role) values (${userId}, ${RLC}, 'teacher')`;
    }),
  );

  test.afterAll(() =>
    run(async (tx) => {
      const circulars = tx`select id from circular where title in (${SPORTS}, ${MEETING})`;
      await tx`delete from circular_read where circular_id in (${circulars})`;
      await tx`delete from circular_audience where circular_id in (${circulars})`;
      await tx`delete from circular where title in (${SPORTS}, ${MEETING})`;
      const users = tx`select id from auth.users where email = ${READER_EMAIL}`;
      await tx`delete from staff_access where user_id in (${users})`;
      await tx`delete from user_profile where user_id in (${users})`;
      await tx`delete from auth.users where email = ${READER_EMAIL}`;
      await tx`delete from staff_employment where staff_id in (select id from staff_member where full_name = ${READER})`;
      await tx`delete from staff_member where full_name = ${READER}`;
    }),
  );

  test("a coordinator posts, changes and withdraws one, and a teacher opens another", async ({ page }) => {
    await signIn(page, "coordinator@raiz.test");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Circulars" }).click();
    await expect(page.getByRole("heading", { name: "Circulars", level: 1 })).toBeVisible();

    await page.getByRole("link", { name: "New circular" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("radio", { name: "Parents" })).toBeChecked();
    await dialog.getByLabel("Title").fill(SPORTS);
    await dialog.getByLabel("Text").fill("On Thursday, on the ground.");
    await dialog.getByRole("radio", { name: "Grades" }).check();
    await dialog.getByRole("button", { name: "Post" }).click();
    await expect(dialog).toContainText("Choose at least one grade");
    await dialog.getByRole("checkbox", { name: "Grade 4" }).check();
    await dialog.getByLabel("or a link").fill("https://example.test/sports");
    await dialog.getByRole("button", { name: "Post" }).click();
    await expect(dialog).toHaveCount(0);
    const row = page.getByTestId("circulars").getByRole("row").filter({ hasText: SPORTS });
    for (const text of ["Academic", "Grade 4", "Posted"]) await expect(row).toContainText(text);

    await row.getByRole("link", { name: SPORTS }).click();
    const record = page.getByTestId("circular-record");
    await expect(record).toContainText("On Thursday, on the ground.");
    await record.getByRole("switch", { name: `Unlock ${SPORTS}` }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Unlock" }).click();
    await record.getByLabel("Text").fill("Moved to Friday.");
    await record.getByRole("checkbox", { name: "Grade 5" }).check();
    await record.getByRole("button", { name: "Save" }).click();
    await expect(record).toContainText("Moved to Friday.");
    await expect(row).toContainText("Grades 4 and 5");
    await expect(record.getByRole("link", { name: "https://example.test/sports" })).toBeVisible();

    await record.getByRole("button", { name: "Withdraw" }).click();
    const asked = page.getByRole("alertdialog");
    await expect(asked).toContainText(`Withdraw ${SPORTS}?`);
    await asked.getByRole("button", { name: "Withdraw" }).click();
    await expect(row).toContainText("Withdrawn");
    await expect(record.getByRole("switch")).toHaveCount(0);
    await expect(record.getByRole("button", { name: "Withdraw" })).toHaveCount(0);

    await page.getByRole("link", { name: "New circular" }).click();
    await dialog.getByRole("radio", { name: "Teachers" }).check();
    await expect(dialog.getByRole("radio", { name: "The whole institution" })).toBeHidden();
    await dialog.getByLabel("Title").fill(MEETING);
    await dialog.getByLabel("Text").fill("In the library at two.");
    await dialog.getByRole("button", { name: "Post" }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole("link", { name: "For teachers" }).click();
    await expect(page.getByTestId("circulars").getByRole("row").filter({ hasText: MEETING })).toContainText(
      "All teachers",
    );

    await signOut(page);
    await signIn(page, READER_EMAIL);
    await page.goto("/my");
    const mine = page.getByTestId("my-circulars").getByRole("listitem").filter({ hasText: MEETING });
    await expect(mine).toContainText("New");
    await expect(mine).toContainText(/Academic, \d{1,2} [A-Z][a-z]{2} \d{4}/);
    await expect(page.getByTestId("my-circulars")).not.toContainText(SPORTS);
    await mine.getByRole("link", { name: MEETING }).click();
    await expect(page.getByRole("dialog")).toContainText("In the library at two.");
    await expect(mine.getByText("New", { exact: true })).toHaveCount(0);
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
    await page.reload();
    await expect(mine).toBeVisible();
    await expect(mine.getByText("New", { exact: true })).toHaveCount(0);
  });
});
