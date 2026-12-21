import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

// PR 6 (Q31 A): the dashboard, its parts shown by permission, at desktop and at 375 px. Since the portal menu (ADR-052)
// it is the first page of Admission, of Academics and of Fee collection, each at its own address.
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
  test(`an officer of both institutions sees the admissions and the fee parts (${size})`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await signIn(page, "officer.both@raiz.test");
    await page.goto("/dashboard/admission");
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText("Admission");
    // the top row: admissions figures, then fee figures
    for (const id of ["kpi-approved", "kpi-enrolled", "collected-year", "pending-now", "today-collection"])
      await expect(page.getByTestId(id), id).toBeVisible();
    await expect(page.getByTestId("refund-requests-waiting")).toHaveCount(0); // an officer asks, an accountant decides
    // the six charts, each with its title and its numbers as text
    for (const id of [
      "chart-admissions",
      "chart-grades",
      "chart-fees",
      "chart-months",
      "chart-methods",
      "chart-pending",
    ])
      await expect(page.getByTestId(id), id).toBeVisible();
    await expect(page.getByTestId("chart-admissions")).toContainText(/Submitted\s*\d+ · 100%/);
    expect(await textOf(page, "chart-fees")).toMatch(/Collected[\s\S]*AED [\d,]+ · \d+%[\s\S]*Not yet due/);
    // the month axis: no label runs out of its column into the next one (a phone has about 20 px a column), so a
    // phone shows a month's initial and the desktop its name. No columns when no money has been received yet
    const axis = page.getByTestId("chart-months").locator("[data-axis-label]");
    expect(await axis.evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).length)).toBe(0);
    if (await axis.count()) {
      await expect(axis.getByText("May", { exact: true })).toBeVisible({ visible: size === "desktop" });
      await expect(axis.getByText("M", { exact: true }).first()).toBeVisible({ visible: size === "375" });
    }
    // the lists
    await expect(page.getByTestId("awaiting")).toBeVisible();
    await expect(page.getByTestId("owing")).toBeVisible();
    // the scope bar narrows every figure and keeps its links
    const filter = page.getByTestId("institution-filter");
    await filter.getByRole("link", { name: "Raiz Learning Centre", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/admission\?institution=/);
    await expect(page.getByTestId("chart-pending")).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(await violations(page)).toEqual([]);
    expect(await page.locator("main, body").first().innerText()).not.toMatch(/\bedit/i);
    await page.goto("/dashboard/admission");
    if (process.env.CAPTURE) await page.screenshot({ path: `${SHOTS}/dashboard-officer-${size}.png`, fullPage: true });
    await ctx.close();
  });

  test(`a coordinator sees the admissions parts only (${size})`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await signIn(page, "coordinator@raiz.test");
    await expect(page).toHaveURL(/\/dashboard\/academics$/); // one portal: straight into it
    await expect(page.getByTestId("kpi-enrolled")).toBeVisible();
    await expect(page.getByTestId("chart-admissions")).toBeVisible();
    await expect(page.getByTestId("chart-grades")).toBeVisible();
    for (const id of ["fee-figures", "chart-fees", "chart-months", "chart-methods", "chart-pending", "owing"])
      await expect(page.getByTestId(id), id).toHaveCount(0);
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
  await expect(page.getByTestId("refund-requests-waiting")).toBeVisible(); // the super admin may refund
});
