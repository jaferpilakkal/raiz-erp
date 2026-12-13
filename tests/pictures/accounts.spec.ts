// Trial branch only, never merged: every Accounts screen, photographed with the wireframe's data.
import { test, type Page } from "@playwright/test";
import { signIn } from "../e2e/helpers";

const RLC = "22222222-2222-4222-8222-222222222222";
const at = (path: string, q: Record<string, string> = {}) =>
  `/accounts${path}?${new URLSearchParams({ institution: RLC, ...q })}`;
const FORMS = ["expense", "pay_bill", "transfer", "to_person", "repay_person", "deposit_paid", "deposit_return", "paid_for_other", "other_income", "receive_owed", "from_person", "deposit_back", "deposit_taken", "bill", "income_later", "person_paid", "adjustment"]; // prettier-ignore
const PAGES: [string, string][] = [
  ["a1-dashboard", at("")],
  ["a1-dashboard-all", at("", { institution: "all" })],
  ...FORMS.map((form): [string, string] => [`a2-${form}`, at("/add", { form })]),
  ["a3-entries", at("/entries", { month: "2027-10" })],
  ["a4-day-close-open", at("/day-close", { day: "2027-10-13" })],
  ["a4-day-close-closed", at("/day-close", { day: "2027-10-12" })],
  ["a5-on-its-way", at("/on-its-way")],
  ["a6-owed", at("/owed")],
  ["a7-money", at("/money")],
  ["a8-month-close", at("/month-close")],
  ...["profit-and-loss", "trial-balance", "balance-sheet", "vat-summary", "day-close-history"].map(
    (report): [string, string] => [`a9-${report}`, at("/reports", { report, from: "2027-09-01", to: "2027-10-14" })],
  ),
  ["a9-balance-sheet-all", at("/reports", { report: "balance-sheet", institution: "all" })],
  ["a10-setup", at("/setup")],
];

async function shoot(page: Page, name: string) {
  for (const [size, width, height] of [
    ["1440", 1440, 900],
    ["375", 375, 812],
    ["1536x600", 1536, 600],
  ] as const) {
    // prettier-ignore
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `pictures/${name}-${size}.png`, fullPage: size !== "1536x600" });
  }
}

test("every Accounts screen", async ({ page }) => {
  test.setTimeout(900_000);
  await signIn(page, "admin@raiz.test");
  for (const [name, url] of PAGES) {
    const r = await page.goto(url);
    if (r?.status() !== 200) console.log(`${name}: HTTP ${r?.status()}`);
    await shoot(page, name);
  }
  // what opens from a link: a bank's book, a supplier's book, an entry's two sides, Reverse, Sort out
  const follow = async (name: string, url: string, link: RegExp) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(url);
    const a = page.getByRole("main").getByRole("link", { name: link }).first();
    if (!(await a.count())) return console.log(`${name}: no link ${link}`);
    await a.click();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await shoot(page, name);
  };
  await follow("a7-book-bank", at("/money"), /^Example Bank$/);
  await follow("a7-book-supplier", at("/owed"), /^Example Bus Company$/);
  // Fee collection's page with the sixth way to pay
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/fee-collection?institution=${RLC}`);
  await page.getByRole("main").getByRole("link", { name: /Example/ }).first().click(); // prettier-ignore
  await page.waitForURL(/fee-collection\/[0-9a-f-]{36}/);
  await page.goto(`${page.url().split("?")[0]}/collect`);
  await page.getByText("Cheque", { exact: true }).first().click({ timeout: 5000 }).catch(() => console.log("f3: no Cheque")); // prettier-ignore
  await shoot(page, "f3-collect-cheque");
  await follow("a3-reverse", at("/entries", { month: "2027-10" }), /^Reverse/);
  await follow("a5-sort-out", at("/on-its-way"), /^Sort out/);
  await follow("a8-bank-charge", at("/month-close"), /^Add bank charge/);
});
