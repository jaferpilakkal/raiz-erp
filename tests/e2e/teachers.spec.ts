import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { RUN, signIn } from "./helpers";

// Stage 2 (T2, T3): the coordinator adds a teacher, opens the profile and takes them off the list.
const NAME = `Tariq Example ${RUN}`;
const EMAIL = `tariq-${RUN}@example.test`;
const RG = "11111111-1111-4111-8111-111111111111";

test.afterAll(async () => {
  const sql = postgres(process.env.DATABASE_URL!);
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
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

  await page.getByRole("button", { name: "Take off the list" }).click();
  const asked = page.getByRole("alertdialog");
  await expect(asked).toContainText(`Take ${NAME} off the teachers list?`);
  await asked.getByRole("button", { name: "Take off the list" }).click();
  await expect(page).toHaveURL(/\/teachers\?institution=/);
  await expect(page.getByRole("heading", { name: "Teachers", level: 1 })).toBeVisible();
  await expect(page.getByTestId("teachers").getByText(NAME)).toHaveCount(0);
});
