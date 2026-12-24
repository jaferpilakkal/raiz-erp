import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { openPortal, RUN, signIn, unlock } from "./helpers";

// an institution's record shows a map: its squares are not asked of OpenStreetMap by a test
test.beforeEach(({ page }) => page.route("https://tile.openstreetmap.org/**", (route) => route.abort()));

// Roles per institution (docs/plans/roles.md, tasks 5 and 6): the institution admin's settings are their own
// institution's; the Staff screen gives a role per institution. Fictional users only.
const RZG = "11111111-1111-4111-8111-111111111111";
const RLC = "22222222-2222-4222-8222-222222222222";
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const section = (page: Page, title: RegExp | string) =>
  page.locator("section", { has: page.getByRole("heading", { name: title }) });

/** A fictional staff member with no role yet, removed again by the caller. */
async function newPerson(label: string) {
  const email = `${label}-${RUN}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  expect(error).toBeNull();
  const id = data.user!.id;
  const sql = postgres(process.env.DATABASE_URL!);
  await sql`insert into user_profile (user_id, full_name, role) values (${id}, ${`Example ${label} ${RUN}`}, null)`;
  await sql`insert into staff_access (user_id, institution_id, role) values (${id}, ${RLC}, 'accountant')`;
  await sql.end();
  return { id, name: `Example ${label} ${RUN}` };
}
async function remove(id: string) {
  const sql = postgres(process.env.DATABASE_URL!);
  await sql`delete from staff_access where user_id = ${id}`;
  await sql`delete from user_profile where user_id = ${id}`;
  await sql.end();
  await admin.auth.admin.deleteUser(id);
}

test("an institution admin opens Fees, Receipts and Class teachers of their institution only", async ({ page }) => {
  await signIn(page, "admin.lc@raiz.test");
  await openPortal(page, "Settings");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Masters" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Fee structure" })).toBeVisible();

  // Institutions: only theirs; the details have no switch; Receipts does; no new institution, no program catalogue
  await page.goto("/masters");
  await expect(page.getByRole("link", { name: "Raiz Global" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add institution" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Add institution" })).toHaveCount(0);
  await expect(section(page, /^Raiz Learning Centre$/).getByRole("switch")).toHaveCount(0);
  const receipts = section(page, /^Receipts$/);
  await expect(receipts).toContainText(/RLC-T[1-3]-\d{4}-0001/);
  await expect(receipts.getByRole("switch")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Programs" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Academic years" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Grades" })).toHaveCount(0);
  await page.goto(`/masters?id=${RZG}`); // another institution's id shows their own
  await expect(page.getByRole("heading", { name: "Raiz Learning Centre", level: 2 }).first()).toBeVisible();
  await expect(page.getByText("Raiz Global")).toHaveCount(0);

  // Fees: their institution in the picker, and a crafted id for the other shows theirs
  await page.goto(`/masters/fees?inst=${RZG}`);
  const picker = page.locator('select[name="inst"]');
  await expect(picker.locator("option")).toHaveText(["Raiz Learning Centre"]);
  await expect(page.getByTestId("copy-fees")).toHaveCount(0); // no other centre to copy from
  const fees = section(page, /^Fees by grade$/);
  await unlock(page, fees);
  await expect(fees.getByRole("button", { name: "Save" })).toBeVisible();
  await fees.getByRole("button", { name: "Cancel" }).click();

  // Class teachers: theirs only
  await page.goto("/masters/staff-members");
  await expect(page.getByTestId("staff-members-RLC")).toBeVisible();
  await expect(page.getByTestId("staff-members-RZG")).toHaveCount(0);

  // its programs and areas are the Super Admin's; the years are read, for re-registration (Y1)
  await page.goto("/masters");
  await expect(page.getByRole("heading", { name: "Receipts", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^(Programs & grades|Transport areas)/ })).toHaveCount(0);
  await expect(section(page, /^Academic years · Raiz Learning Centre$/).getByRole("switch")).toHaveCount(0);
});

test("a Super Admin gives a person officer in one institution and accountant in the other", async ({ page }) => {
  const person = await newPerson("roles");
  try {
    await signIn(page, "admin@raiz.test");
    await page.goto(`/masters/staff?user=${person.id}`);
    const box = section(page, person.name);
    await expect(box).toContainText("Raiz Learning Centre: Accountant");
    await unlock(page, box);
    await expect(box.getByLabel("Super Admin")).not.toBeChecked();
    await box.getByRole("group", { name: "Raiz Global" }).getByLabel("Admission Officer").check();
    await expect(box.getByRole("group", { name: "Raiz Learning Centre" }).getByLabel("Accountant")).toBeChecked();
    await box.getByRole("button", { name: "Save" }).click();
    await expect(box.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    await expect(box).toContainText("Raiz Global: Admission Officer");
    await expect(box).toContainText("Raiz Learning Centre: Accountant");
    const sql = postgres(process.env.DATABASE_URL!);
    const rows = await sql`select institution_id, role from staff_access where user_id = ${person.id} order by role`;
    await sql.end();
    expect(rows.map((r) => `${r.institution_id}:${r.role}`).sort()).toEqual(
      [`${RZG}:admission_officer`, `${RLC}:accountant`].sort(),
    );

    // Admin of every institution is refused, and the section stays unlocked
    await unlock(page, box);
    await box.getByRole("group", { name: "Raiz Global" }).getByLabel("Institution Admin").check();
    await box.getByRole("group", { name: "Raiz Learning Centre" }).getByLabel("Institution Admin").check();
    await box.getByRole("button", { name: "Save" }).click();
    await expect(box.getByRole("alert")).toContainText("Admin of every institution is a Super Admin");
    await expect(box.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  } finally {
    await remove(person.id);
  }
});

test("an institution admin sees only their institution's staff and invites an officer for it", async ({ page }) => {
  const person = await newPerson("lc-staff");
  const email = `invited-lc-${RUN}@example.com`;
  try {
    await signIn(page, "admin.lc@raiz.test");
    await page.goto("/masters/staff");
    await expect(page.getByRole("link", { name: person.name })).toBeVisible();
    await expect(page.getByRole("link", { name: "Demo Super Admin" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Demo Admission Officer" })).toHaveCount(0); // Raiz Global only

    const invite = section(page, "Invite staff");
    await expect(invite.getByLabel("Super Admin")).toHaveCount(0);
    await expect(invite.getByRole("group", { name: "Raiz Global" })).toHaveCount(0);
    await invite.getByLabel("Email").fill(email);
    await invite.getByLabel("Full name").fill(`Example Invited ${RUN}`);
    await invite.getByRole("group", { name: "Raiz Learning Centre" }).getByLabel("Admission Officer").check();
    await invite.getByRole("button", { name: "Send invite" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Done." })).toBeVisible();

    const sql = postgres(process.env.DATABASE_URL!);
    const rows = await sql`
      select a.institution_id, a.role, p.role as profile from auth.users u
      join staff_access a on a.user_id = u.id join user_profile p on p.user_id = u.id where u.email = ${email}`;
    await sql.end();
    expect(rows.map((r) => [r.institution_id, r.role, r.profile])).toEqual([[RLC, "admission_officer", null]]);
  } finally {
    await remove(person.id);
    const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
    const invited = data.users.find((u) => u.email === email);
    if (invited) await remove(invited.id);
  }
});
