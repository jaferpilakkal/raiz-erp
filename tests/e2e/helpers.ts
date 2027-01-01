import { expect, type Browser, type Locator, type Page, type Request } from "@playwright/test";
import type postgres from "postgres";
import sharp from "sharp";

// Fictional local seed users (supabase/seed.sql). Run after `pnpm db:reset`.
export const PASSWORD = "Test-pass-12345";

export async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(landed(page)).toBeVisible();
}

/**
 * Where a sign-in arrives (ADR-052): the portal menu for a login with more than one portal; with one, its first page
 * (Academics' dashboard, HR's, a class teacher's class); with none, My page.
 */
export const landed = (page: Page) =>
  page
    .getByTestId("portal-menu")
    .or(page.getByTestId("dashboard-shell"))
    .or(page.getByTestId("class-students"))
    .or(page.getByTestId("transport-figures"))
    .or(page.getByRole("heading", { name: /^(HR dashboard|My page)( \d+)?$/, level: 1 }));

/** Presses a portal's tile on the menu page, and waits for that portal's sidebar. */
export async function openPortal(page: Page, name: string) {
  await page.waitForLoadState(); // a sign-in still on its way would lose its session to a new address
  if (!page.url().endsWith("/portals")) await page.goto("/portals");
  // a tile's name is followed by its line ("Accounts The books of each institution"), so the start tells them apart
  await page
    .getByRole("navigation", { name: "Portals" })
    .getByRole("link", { name: new RegExp(`^${name}`) })
    .click();
  await expect(page.getByTestId("portal-name")).toHaveText(name); // in the folded menu on a phone, still in the page
}

export async function signOut(page: Page) {
  await page.getByTestId("account-menu").click(); // Sign out is in the account menu
  await page.click('button:has-text("Sign out")');
  await expect(page).toHaveURL(/\/login/);
}

/** Fills every required field. institution: "Raiz Global" (KG 1) or "Raiz Learning Centre" (Grade 3). */
export async function fillForm(page: Page, name: string, institution: "Raiz Global" | "Raiz Learning Centre") {
  await page.locator('select[name="institutionId"]').selectOption({ label: institution });
  await page
    .locator('select[name="gradeId"]')
    .selectOption({ label: institution === "Raiz Global" ? "KG 1" : "Grade 3" });
  await page.getByLabel("New admission").check();
  await page.getByLabel("Name of the student").fill(name);
  await page.getByLabel("Date of birth").fill("2019-04-05");
  await page.getByLabel("Gender").selectOption("girl");
  await page.getByLabel("Nationality & state").fill("Indian, Kerala");
  // its own email, so two forms of a run are not brothers and sisters
  await page
    .getByLabel("Email ID")
    .first()
    .fill(`parent-${crypto.randomUUID().slice(0, 8)}@example.com`);
  await page.getByLabel("Mobile number").fill("50 000 0000"); // the code is in its own picker
  await page.getByLabel("Name of the father").fill("Fictional Father");
  await page.locator('select[name="areaId"]').selectOption({ label: "Baniyas" });
  await page.getByLabel("Villa details").fill("Villa 1, Street 2");
}

/** Sends the admission form through its review page (owner, 7 Dec 2026): Review, then the confirm button. */
export async function sendForm(page: Page, confirm = "Confirm and submit") {
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: confirm }).click();
}

export const RUN = Date.now().toString(36);
let nth = 0;

/** A parent submits a Raiz Learning Centre Grade 3 form (own rate-limit window), with a photo and the bus if asked. */
export async function submitForm(browser: Browser, spec: string, label: string, photo = false, bus = false) {
  const name = `E2E ${RUN} ${spec} ${label} ${++nth}`;
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `e2e-${spec}-${RUN}-${nth}` } });
  const page = await ctx.newPage();
  await page.goto("/apply");
  await fillForm(page, name, "Raiz Learning Centre");
  if (bus) await page.locator('input[name="transportOptIn"][value="yes"]').check();
  if (photo) {
    const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#456" } })
      .png()
      .toBuffer();
    await page.setInputFiles('input[name="photo"]', { name: "photo.png", mimeType: "image/png", buffer: png });
  }
  await sendForm(page);
  await expect(page.getByTestId("reference")).toBeVisible();
  await ctx.close();
  return name;
}

/** Opens the form from the list and confirms it on screen 5: Continue opens the Fees tab. */
export async function confirmFromList(page: Page, name: string) {
  await page.goto(`/submissions?status=all&q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name, exact: true }).click();
  await page.getByRole("link", { name: "Fees", exact: true }).click();
  await page.getByRole("button", { name: "Confirm and continue" }).first().click();
  // the button stands on the Fees tab already, so its address says nothing: the form is confirmed once the button is gone
  await expect(page.getByRole("button", { name: "Confirm and continue" })).toHaveCount(0);
  return page.url();
}

/**
 * Switches a section on: clicks its lock switch and confirms in the app's dialog ("Unlock this section?"). `section`
 * is the section's name (the switch's "Unlock <name>") or a locator that holds exactly one switch.
 */
export async function unlock(page: Page, section: string | Locator) {
  const toggle =
    typeof section === "string" ? page.getByRole("switch", { name: `Unlock ${section}` }) : section.getByRole("switch");
  await toggle.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Unlock", exact: true }).click();
}

/** Comes back to the window, as from another app; whether the page then asked for its data again (`RefreshOnReturn`). */
export async function comeBack(page: Page) {
  let asked = false;
  const see = (r: Request) => {
    if (r.method() === "HEAD" && r.url().endsWith("/sw.js")) asked = true;
  };
  page.on("request", see);
  await page.waitForTimeout(2100); // two returns closer than two seconds are one
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(500);
  page.off("request", see);
  return asked;
}

/** The seed's institutions (supabase/seed.sql). */
const INSTITUTION_ID = {
  "Raiz Global": "11111111-1111-4111-8111-111111111111",
  "Raiz Learning Centre": "22222222-2222-4222-8222-222222222222",
};

/** Opens or closes a year of an institution to the parent form (screen 10 → Academic years), as a signed-in super admin. */
export async function parentForm(page: Page, institution: keyof typeof INSTITUTION_ID, year: string, open: boolean) {
  await page.goto(`/masters?id=${INSTITUTION_ID[institution]}`);
  const box = page.locator("section", { has: page.getByRole("heading", { name: `Academic years · ${institution}` }) });
  await unlock(page, box);
  await box
    .getByRole("row")
    .filter({ has: page.locator(`input[value="${year}"]`) })
    .getByRole("checkbox")
    .setChecked(open);
  await box.getByRole("button", { name: "Save" }).click();
  await expect(box.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  return box;
}

/**
 * Saves F3's payment. An amount above Pending asks first (requirements P2.5; the owner, 8 Dec 2026), and what is due
 * depends on the day the suite runs: before the year starts nothing is, so every payment asks.
 */
export async function savePayment(page: Page) {
  const digits = (s: string | null) => Number((s ?? "").replace(/[^\d]/g, ""));
  const amount = Number(await page.getByLabel("Amount (AED)").inputValue());
  const pending = digits(await page.getByTestId("pending-now").textContent());
  // "Pay ahead?" asks above Pending; while nothing is due, above the first term that still owes (Q32 B), which F3
  // offers as its "Term n" figure
  const term = page.getByRole("button", { name: /^Term \d AED / });
  const within =
    pending > 0 || !(await term.count()) ? pending : digits((await term.textContent())!.replace(/^Term \d/, ""));
  await page.getByRole("button", { name: /^Save payment/ }).click();
  if (amount > within) await page.getByRole("alertdialog").getByRole("button", { name: "Save payment" }).click();
}

/**
 * Once a spec's own payments are deleted: the numbers they had are free again and each series starts at its first number,
 * which masters.spec expects next. In the caller's transaction, with the triggers off.
 */
export async function clearNumbers(tx: postgres.TransactionSql, institutionId: string) {
  await tx`delete from number_counter where institution_id = ${institutionId}`;
  await tx`delete from issued_number i where i.institution_id = ${institutionId}
    and not exists (select 1 from payment p where p.institution_id = i.institution_id
      and i.number in (p.receipt_no, p.credit_note_no))
    and not exists (select 1 from refund r where r.institution_id = i.institution_id and r.credit_note_no = i.number)`;
}

/**
 * The institution's last school year that is over, for the student of `enrolmentId`: completed, with this much tuition
 * and nothing paid. The caller takes the enrolment and its plan away again.
 */
export async function owedBefore(sql: postgres.Sql, enrolmentId: string, shortCode: string, owes: number) {
  const [e] = await sql<{ id: string; plan: string; year: string }[]>`
    with y as (select y.* from academic_year y join institution i on i.id = y.institution_id
        where i.short_code = ${shortCode} and y.end_date < current_date order by y.end_date desc limit 1),
      g as (select id, program_id from grade where institution_id = (select institution_id from y)
        order by sequence desc, id limit 1),
      p as (insert into fee_plan (institution_id, academic_year_id, grade_id, admission_type, frozen_at, months_from, term_months)
        select y.institution_id, y.id, g.id, 'new', now(), y.start_date, y.term_months from y, g returning id),
      l as (insert into fee_plan_line (fee_plan_id, kind, label, charge_basis, amount, standard_amount, sort_order)
        select id, 'tuition'::fee_line_kind, 'Tuition fee', 'termly'::line_basis, ${owes}::int, ${owes}::int, 0 from p)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status, status_effective_date)
    select e.student_id, y.id, y.institution_id, g.program_id, g.id, 'new', y.start_date, p.id, 'completed', y.end_date
    from enrolment e, y, g, p where e.id = ${enrolmentId}
    returning id, fee_plan_id as plan, (select label from y) as year`;
  return { ...e!, year: e!.year.replace("-", "–") };
}
