import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { RUN, signIn } from "./helpers";

// PR 6 (Q31 A): the dashboard's parts, at desktop and at 375 px. Since the portal menu (ADR-052, N5) they are three
// dashboards: Admission's, Academics' and Fee collection's, each with what it is about and nothing of the other two.
// The captures go to docs/ui-audit/screenshots/8dec/ (set CAPTURE=1; they are looked at by a person, not compared).
// axe-core runs on the page itself: charts have their numbers as text, nothing sideways, no violation.
const axeSource = createRequire(`${process.cwd()}/`).resolve("axe-core/axe.min.js");
const SIZES = [
  ["desktop", { width: 1440, height: 900 }],
  ["375", { width: 375, height: 812 }],
] as const;
const SHOTS = "docs/ui-audit/screenshots/8dec";

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function violations(page: Page) {
  await page.addScriptTag({ path: axeSource });
  return page.evaluate(async () => {
    const axe = (
      window as unknown as {
        axe: { run: (c: Element) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> };
      }
    ).axe;
    const r = await axe.run(document.querySelector('[data-testid="dashboard-shell"]')!);
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  });
}

// a chart's numbers are text: every bar row, ring part and column table cell has words and digits in it
const textOf = (page: Page, id: string) => page.getByTestId(id).innerText();

for (const [size, viewport] of SIZES) {
  test(`an officer of both institutions finds admissions under Admission and money under Fee collection (${size})`, async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await signIn(page, "officer.both@raiz.test");
    await page.goto("/dashboard/admission");
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText("Admission");
    // Admission's dashboard: the four figures, the list that waits, this intake, the chart of admissions
    for (const id of ["kpi-approved", "kpi-enrolled", "awaiting", "chart-admissions"])
      await expect(page.getByTestId(id), id).toBeVisible();
    await expect(page.getByRole("heading", { name: "This intake" })).toBeVisible();
    await expect(page.getByTestId("chart-admissions")).toContainText(/Submitted\s*\d+ · 100%/);
    // nothing of Fee collection's or of Academics' is on it
    for (const id of [
      "fee-figures",
      "chart-fees",
      "chart-months",
      "chart-methods",
      "chart-pending",
      "owing",
      "chart-grades",
    ])
      await expect(page.getByTestId(id), id).toHaveCount(0);
    // the day under the title (N3)
    await expect(page.locator("header").first()).toContainText(
      /(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d{1,2} [A-Z][a-z]+ \d{4}/,
    );
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(await violations(page)).toEqual([]);
    if (process.env.CAPTURE)
      await page.screenshot({ path: `${SHOTS}/dashboard-admission-officer-${size}.png`, fullPage: true });

    // Fee collection's dashboard: the fee figures, the dark tile first, and the charts about money
    await page.goto("/dashboard/fees");
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText("Fee collection");
    for (const id of ["collected-year", "pending-now", "today-collection"])
      await expect(page.getByTestId(id), id).toBeVisible();
    await expect(page.getByTestId("refund-requests-waiting")).toHaveCount(0); // an officer asks, an accountant decides
    for (const id of ["chart-fees", "chart-months", "chart-methods", "chart-pending"])
      await expect(page.getByTestId(id), id).toBeVisible();
    for (const id of ["kpi-approved", "kpi-enrolled", "awaiting", "chart-admissions", "chart-grades"])
      await expect(page.getByTestId(id), id).toHaveCount(0);
    expect(await textOf(page, "chart-fees")).toMatch(/Collected[\s\S]*AED [\d,]+ · \d+%[\s\S]*Not yet due/);
    // the month axis: no label runs out of its column into the next one (a phone has about 20 px a column), so a
    // phone shows a month's initial and the desktop its name. No columns when no money has been received yet
    const axis = page.getByTestId("chart-months").locator("[data-axis-label]");
    expect(await axis.evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).length)).toBe(0);
    if (await axis.count()) {
      await expect(axis.getByText("May", { exact: true })).toBeVisible({ visible: size === "desktop" });
      await expect(axis.getByText("M", { exact: true }).first()).toBeVisible({ visible: size === "375" });
    }
    // the list
    await expect(page.getByTestId("owing")).toBeVisible();
    // the scope bar narrows every figure and keeps its links
    const filter = page.getByTestId("institution-filter");
    await filter.getByRole("link", { name: "Raiz Learning Centre", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/fees\?institution=/);
    await expect(page.getByTestId("chart-pending")).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(await violations(page)).toEqual([]);
    expect(await page.locator("main, body").first().innerText()).not.toMatch(/\bedit/i);
    await page.goto("/dashboard/fees");
    if (process.env.CAPTURE)
      await page.screenshot({ path: `${SHOTS}/dashboard-fees-officer-${size}.png`, fullPage: true });
    await ctx.close();
  });

  test(`a coordinator's dashboard is Academics': who waits for a division, and the students by grade (${size})`, async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await signIn(page, "coordinator@raiz.test");
    await expect(page).toHaveURL(/\/dashboard\/academics$/); // one portal: straight into it
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText("Academics");
    await expect(page.getByTestId("kpi-approved")).toContainText("Awaiting division");
    await expect(page.getByTestId("chart-grades")).toBeVisible();
    for (const id of [
      "kpi-enrolled",
      "awaiting",
      "chart-admissions",
      "fee-figures",
      "chart-fees",
      "chart-months",
      "chart-methods",
      "chart-pending",
      "owing",
    ])
      await expect(page.getByTestId(id), id).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "This intake" })).toHaveCount(0);
    // the other two dashboards are not theirs: each leads back to where they land
    for (const path of ["/dashboard/admission", "/dashboard/fees"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/dashboard\/academics$/);
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(await violations(page)).toEqual([]);
    if (process.env.CAPTURE)
      await page.screenshot({ path: `${SHOTS}/dashboard-coordinator-${size}.png`, fullPage: true });
    await ctx.close();
  });
}

test("the super admin's grade chart is coloured by institution, with a legend that names them", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  await page.goto("/dashboard/academics");
  const grades = page.getByTestId("chart-grades");
  await expect(grades).toBeVisible();
  const legend = grades.getByRole("list", { name: "Legend" });
  if (await legend.count()) await expect(legend).toContainText(/Raiz Global[\s\S]*Raiz Learning Centre/);
  // a super admin sees every dashboard, each in its portal (N5)
  await page.goto("/dashboard/fees");
  await expect(page.getByTestId("refund-requests-waiting")).toBeVisible(); // the super admin may refund
  await page.goto("/dashboard/admission");
  await expect(page.getByTestId("awaiting")).toBeVisible();
});

// Stage 2 task 9.2 (T1): the coordinator's new parts, and a class without a teacher under Needs action.
test.describe("the coordinator's day", () => {
  const DIVISION = `N${String(RUN).slice(-5)}`;
  const RLC = "22222222-2222-4222-8222-222222222222"; // the seeded coordinator's own
  const PUPIL = `Day Example ${RUN}`;
  const run = async (fn: (tx: postgres.TransactionSql) => Promise<unknown>) => {
    const sql = postgres(process.env.DATABASE_URL!);
    try {
      await sql.begin(async (tx) => {
        await tx`set local session_replication_role = replica`; // approval and fees are not part of this test
        await fn(tx);
      });
    } finally {
      await sql.end();
    }
  };

  test.beforeAll(() =>
    run(async (tx) => {
      const [d] = await tx`insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity)
        select ${RLC}, y.id, g.program_id, g.id, ${DIVISION}, 20
        from academic_year y, grade g where y.institution_id = ${RLC} and g.institution_id = ${RLC}
          and current_date between y.start_date and y.end_date limit 1
        returning id, academic_year_id, program_id, grade_id`;
      // a child in it: Divisions opens on the year of the day once that year has children
      const [s] = await tx`insert into student (admission_no, full_name, dob, gender, status)
        values (${`DAY-${RUN}`.toUpperCase()}, ${PUPIL}, '2015-03-04', 'girl', 'active') returning id`;
      const [plan] = await tx`insert into fee_plan (institution_id, academic_year_id, grade_id, admission_type)
        values (${RLC}, ${d!.academic_year_id}, ${d!.grade_id}, 'new') returning id`;
      await tx`insert into enrolment
          (student_id, institution_id, academic_year_id, program_id, grade_id, division_id, fee_plan_id, status)
        values (${s!.id}, ${RLC}, ${d!.academic_year_id}, ${d!.program_id}, ${d!.grade_id}, ${d!.id}, ${plan!.id}, 'enrolled')`;
    }),
  );
  test.afterAll(() =>
    run(async (tx) => {
      const pupils = tx`select id from student where full_name = ${PUPIL}`;
      await tx`delete from fee_plan where id in (select fee_plan_id from enrolment where student_id in (${pupils}))`;
      await tx`delete from enrolment where student_id in (${pupils})`;
      await tx`delete from student where full_name = ${PUPIL}`;
      await tx`delete from division where name = ${DIVISION}`;
    }),
  );

  test("shows what waits, who is away and what comes; Choose opens the class on Divisions", async ({ page }) => {
    await signIn(page, "coordinator@raiz.test");
    await page.goto("/dashboard/academics");
    for (const name of ["Needs action", "Teachers away today", "Coming up"])
      await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Add leave" })).toBeVisible();
    const line = page.getByTestId("needs-action").getByRole("row").filter({ hasText: DIVISION });
    await expect(line).toContainText("No teacher");
    await expect(line).toContainText(`${DIVISION} has no class teacher`);
    await line.getByRole("link", { name: /^Choose/ }).click();
    await expect(page).toHaveURL(/\/divisions\?.*division=.*#division$/);
    await expect(page.getByTestId("division-record")).toContainText(`Division ${DIVISION}`);
  });
});
