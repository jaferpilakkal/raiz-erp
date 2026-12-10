import { expect, test, type Page } from "@playwright/test";
import { signIn, signOut } from "./helpers";

// The owner's changes of 9 Dec 2026 (docs/plans/changes-9dec.md, PR 1): the sign-in line, filter dropdowns that apply
// when chosen (typed text waits for Search or Enter), and lists that open on the view people work from.

/** Marks the page, so a reload (which drops the mark) can be told from none. */
const mark = (page: Page) => page.evaluate(() => ((window as unknown as { kept: boolean }).kept = true));
const marked = (page: Page) => page.evaluate(() => (window as unknown as { kept?: boolean }).kept === true);
const combo = (page: Page, name: string) => page.getByRole("combobox", { name, exact: true });

test("the sign-in frame carries Raiz's tagline", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByText("Get Rooted With Raiz", { exact: true })).toBeVisible();
  await page.goto("/forgot-password");
  await expect(page.getByText("Get Rooted With Raiz", { exact: true })).toBeVisible();
});

test("Submissions opens on Submitted; a dropdown applies at once, typed text on Enter; All stays chosen", async ({
  page,
}) => {
  await signIn(page, "admin@raiz.test");
  await page.goto("/submissions");
  const tabs = page.getByRole("navigation", { name: "Status" });
  await expect(tabs.getByRole("link", { name: /^Submitted/ })).toHaveAttribute("aria-current", "page");

  // typing does not reload; Enter does
  await mark(page);
  await page.getByLabel("Search", { exact: true }).fill("zz no such form");
  await expect(page).not.toHaveURL(/q=zz/);
  expect(await marked(page)).toBe(true);
  await page.getByLabel("Search", { exact: true }).press("Enter");
  await page.waitForURL(/q=zz/);

  // a dropdown reloads at once, without Search, and keeps the tab and the typed text
  await combo(page, "Type").selectOption({ label: "New" });
  await page.waitForURL(/type=new/);
  expect(new URL(page.url()).searchParams.get("status")).toBe("submitted");
  expect(new URL(page.url()).searchParams.get("q")).toBe("zz no such form");

  // "All" is carried as itself through the other filters and Export
  await page.getByRole("link", { name: "Clear" }).click();
  await tabs.getByRole("link", { name: /^All/ }).click();
  await page.waitForURL(/status=all/);
  await combo(page, "Type").selectOption({ label: "Re-registration" });
  await page.waitForURL(/type=re_registration/);
  expect(new URL(page.url()).searchParams.get("status")).toBe("all");
  await expect(tabs.getByRole("link", { name: /^All/ })).toHaveAttribute("aria-current", "page");
  await signOut(page);
});

test("Students opens on Enrolled and Fee accounts on Pending; their dropdowns apply at once", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  await page.goto("/students");
  await expect(combo(page, "Status")).toHaveValue("enrolled");
  await combo(page, "Status").selectOption({ label: "All statuses" });
  await page.waitForURL(/status=all/);
  await expect(combo(page, "Status")).toHaveValue("all");
  await combo(page, "Status").selectOption({ label: "Withdrawn" });
  await page.waitForURL(/status=withdrawn/);
  // typing in the search box does not reload
  await mark(page);
  await page.getByLabel("Search", { exact: true }).fill("zz");
  expect(await marked(page)).toBe(true);
  await expect(page).not.toHaveURL(/q=zz/);

  await page.goto("/fee-collection");
  const tabs = page.getByRole("navigation", { name: "Payment" });
  await expect(tabs.getByRole("link", { name: /^Pending/ })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: /^All/ }).click();
  await page.waitForURL(/payment=all/);
  await combo(page, "Term").selectOption({ label: "Term 2" });
  await page.waitForURL(/term=2/);
  expect(new URL(page.url()).searchParams.get("payment")).toBe("all");
  await expect(tabs.getByRole("link", { name: /^All/ })).toHaveAttribute("aria-current", "page");
  await signOut(page);
});
