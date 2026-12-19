import { expect, test, type Page } from "@playwright/test";
import { signIn, signOut } from "./helpers";

// The owner's changes of 9 Dec 2026 (docs/plans/changes-9dec.md, PR 1): the sign-in line, filter dropdowns that apply
// when chosen, and lists that open on the view people work from. The owner, 12 Dec 2026: every search box lists what
// matches as it is typed, in every tab or status, whichever is open.

/** Marks the page, so a reload (which drops the mark) can be told from none. */
const mark = (page: Page) => page.evaluate(() => ((window as unknown as { kept: boolean }).kept = true));
const marked = (page: Page) => page.evaluate(() => (window as unknown as { kept?: boolean }).kept === true);
const combo = (page: Page, name: string) => page.getByRole("combobox", { name, exact: true });
const search = (page: Page) => page.getByLabel("Search", { exact: true });
const param = (page: Page, name: string) => new URL(page.url()).searchParams.get(name);

test("the sign-in frame carries Raiz's tagline", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByText("Get Rooted with Raiz!", { exact: true })).toBeVisible();
  await page.goto("/forgot-password");
  await expect(page.getByText("Get Rooted with Raiz!", { exact: true })).toBeVisible();
});

test("Submissions opens on Submitted; a dropdown applies at once, a search as it is typed; All stays chosen", async ({
  page,
}) => {
  await signIn(page, "admin@raiz.test");
  await page.goto("/submissions");
  const tabs = page.getByRole("navigation", { name: "Status" });
  await expect(tabs.getByRole("link", { name: /^Submitted/ })).toHaveAttribute("aria-current", "page");

  // typing lists what matches with no reload, from every tab ("All" is lit); Enter adds nothing
  await mark(page);
  await search(page).pressSequentially("zz no such form");
  await page.waitForURL(/q=zz/);
  await expect(page.getByText("No forms match these filters.")).toBeVisible();
  await expect(tabs.getByRole("link", { name: /^All/ })).toHaveAttribute("aria-current", "page");
  await search(page).press("Enter");
  await expect(search(page)).toBeFocused();
  expect(await marked(page)).toBe(true);
  // emptying the box is back on the tab it was typed on
  await search(page).fill("");
  await page.waitForURL((u) => !u.searchParams.has("q"));
  await expect(tabs.getByRole("link", { name: /^Submitted/ })).toHaveAttribute("aria-current", "page");
  expect(await marked(page)).toBe(true);

  // a dropdown reloads at once and keeps the tab and the typed text
  await search(page).fill("zz no such form");
  await page.waitForURL(/q=zz/);
  await combo(page, "Type").selectOption({ label: "New" });
  await page.waitForURL(/type=new/);
  expect(param(page, "status")).toBe("submitted");
  expect(param(page, "q")).toBe("zz no such form");

  // opening a tab ends the search and empties its box, also straight after typing
  await search(page).fill("zz other");
  await tabs.getByRole("link", { name: /^Approved/ }).click();
  await page.waitForURL(/status=approved/);
  expect(param(page, "q")).toBeNull();
  await expect(search(page)).toHaveValue("");

  // "All" is carried as itself through the other filters and Export
  await page.getByRole("link", { name: "Clear", exact: true }).click();
  await expect(combo(page, "Type")).toHaveValue(""); // the dropdown is cleared with the list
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
  // the year is picked by its name: each institution's own year of that name is listed, and the choice stays (A8)
  const opensOn = await combo(page, "Academic year").inputValue();
  await combo(page, "Academic year").selectOption("2025-2026");
  await page.waitForURL(/year=2025-2026/);
  await expect(page.getByRole("link", { name: "Omar Rahman" })).toBeVisible(); // Raiz Learning Centre
  await expect(page.getByRole("link", { name: "Riya Menon" })).toBeVisible(); // Raiz Global
  await page.getByTestId("export").click();
  await expect(page.getByTestId("export-csv")).toHaveAttribute("href", /year=2025-2026/);
  await page.keyboard.press("Escape");
  await combo(page, "Academic year").selectOption(opensOn);
  await page.waitForURL((u) => u.searchParams.get("year") === opensOn);
  await combo(page, "Status").selectOption({ label: "Withdrawn" });
  await page.waitForURL(/status=withdrawn/);
  // a search looks in every status, without a reload; emptied, the status is back; choosing a status ends it
  // (students.spec finds an Approved student from Enrolled)
  await mark(page);
  await search(page).fill("zz no such student");
  await expect(page.getByText("No students match these filters.")).toBeVisible();
  await expect(combo(page, "Status")).toHaveValue("all");
  await search(page).fill("");
  await expect(combo(page, "Status")).toHaveValue("withdrawn");
  expect(await marked(page)).toBe(true);
  // so is it when another dropdown was changed during the search
  await search(page).fill("zz no such student");
  await expect(combo(page, "Status")).toHaveValue("all");
  await combo(page, "Institution").selectOption({ index: 1 });
  await page.waitForURL(/institution=[^&]/);
  await expect(combo(page, "Status")).toHaveValue("all");
  await search(page).fill("");
  await expect(combo(page, "Status")).toHaveValue("withdrawn");
  await search(page).fill("zz no such student");
  await expect(combo(page, "Status")).toHaveValue("all");
  await combo(page, "Status").selectOption({ label: "Enrolled" });
  await page.waitForURL((u) => u.searchParams.get("status") === "enrolled" && !u.searchParams.has("q"));
  await expect(search(page)).toHaveValue("");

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
