import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { PASSWORD } from "./helpers";

/**
 * Every page at phone size, found by following the links from where a login lands (ADR-062): nothing on a phone scrolls
 * sideways, neither the page nor a box inside it, and nothing is cut off at the right edge.
 *
 * With PHONE_SHOTS=<folder> it also photographs each page there and writes what it measured to <folder>/<login>.json;
 * PHONE_LOGINS="a@raiz.test,family:parent@example.com" adds logins ("family:" signs in as a parent).
 */
const SHOTS = process.env.PHONE_SHOTS;
const WIDTH = 375;
const LOGINS = ["", "admin@raiz.test", ...(process.env.PHONE_LOGINS?.split(",").filter(Boolean) ?? [])];

test.use({
  browserName: process.env.PHONE_BROWSER === "webkit" ? "webkit" : "chromium", // an iPhone's own engine
  viewport: { width: WIDTH, height: 812 },
  deviceScaleFactor: SHOTS ? 2 : 1,
  hasTouch: true,
  isMobile: true,
});

/** One address stands for all of its kind: ids and dates are one, a dialog or a tab each counts. */
function kind(url: URL) {
  const one = (s: string) => s.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "id").replace(/\d+/g, "0");
  const query = [...url.searchParams]
    .map(([k, v]) => `${k}=${/^[a-z_-]{2,24}$/.test(v) ? v : "x"}`)
    .sort()
    .join("&");
  return `${one(url.pathname)}${query ? `?${query}` : ""}`;
}

/** What is wider than the phone: the page, a box that scrolls sideways, a text cut off at the edge. */
function tooWide(width: number) {
  const seen = (el: Element) => {
    const r = el.getBoundingClientRect();
    return (
      r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== "hidden" && !el.closest(".leaflet-container")
    );
  };
  const name = (el: Element) =>
    `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.getAttribute("data-testid") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 60)}"`;
  const found: string[] = [];
  const page = document.documentElement.scrollWidth;
  if (page > width + 1) found.push(`the page is ${page} px wide`);
  for (const el of document.querySelectorAll("body *")) {
    if (!seen(el)) continue;
    const x = getComputedStyle(el).overflowX;
    if ((x === "auto" || x === "scroll") && el.scrollWidth > el.clientWidth + 1)
      found.push(`scrolls sideways, ${el.scrollWidth} in ${el.clientWidth} px: ${name(el)}`);
    // a leaf whose text runs past the right edge, or a button that does (one in the fixed bar at the foot too)
    if (
      ((!el.children.length && el.textContent?.trim()) || el.matches("a, button")) &&
      el.getBoundingClientRect().right > width + 1
    )
      found.push(`cut off at the edge: ${name(el)}`);
  }
  return [...new Set(found)].slice(0, 12);
}

/** Buttons, links and fields a finger can miss (under 40 px high): written down for the pictures, not held. */
function smallTargets() {
  const small = [...document.querySelectorAll("a[href], button, input:not([type=hidden]), select, summary")].filter(
    (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1 && r.height < 40 && getComputedStyle(el).display !== "inline";
    },
  );
  return small
    .map(
      (el) =>
        `${Math.round(el.getBoundingClientRect().height)} ${el.tagName.toLowerCase()} ${(el.textContent || el.getAttribute("aria-label") || el.getAttribute("name") || "").trim().slice(0, 24)}`,
    )
    .slice(0, 20);
}

async function signIn(page: Page, login: string) {
  const at = login.startsWith("family:") ? "/family/sign-in" : "/login";
  await page.goto(at);
  await page.fill('input[name="email"]', login.replace("family:", ""));
  await page.fill('input[name="password"]', PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((u) => u.pathname !== at);
}

type Seen = { url: string; wide: string[]; small: string[]; error?: string };

/** Visits a page of each kind that can be reached by links from `start`, four at a time. */
async function crawl(context: BrowserContext, base: string, start: string[], folder: string) {
  const seen = new Map<string, Seen>();
  const perPath = new Map<string, number>();
  let next = start;
  while (next.length) {
    const todo = next.filter((u) => {
      const url = new URL(u, base);
      const [at] = kind(url).split("?");
      const n = perPath.get(at!) ?? 0;
      if (seen.has(kind(url)) || n >= 10) return false; // enough of one page's filters
      perPath.set(at!, n + 1);
      seen.set(kind(url), { url: u, wide: [], small: [] });
      return true;
    });
    next = [];
    const visit = async (page: Page) => {
      for (let u = todo.shift(); u; u = todo.shift()) {
        const entry = seen.get(kind(new URL(u, base)))!;
        try {
          await page.goto(u, { waitUntil: "load" });
          await page.evaluate(() => document.fonts.ready);
          // a window the address asks for opens once the page's script runs: it is measured open, not missed
          await page
            .waitForFunction(() => !document.querySelector("dialog:not([open])"), null, { timeout: 3_000 })
            .catch(() => {});
          await page.waitForTimeout(250); // the boxes measure themselves after the first paint, a sheet slides up
          entry.wide = await page.evaluate(tooWide, WIDTH);
          entry.small = await page.evaluate(smallTargets);
          if (SHOTS) {
            const file =
              kind(new URL(u, base))
                .replace(/^\//, "")
                .replace(/[^\w=-]+/g, "_") || "home";
            await page.screenshot({
              path: path.join(folder, `${file.slice(0, 120)}.jpg`),
              fullPage: true,
              type: "jpeg",
              quality: 70,
            });
          }
          const links = await page.$$eval("a[href]", (as) => as.map((a) => (a as HTMLAnchorElement).href));
          for (const href of links) {
            const url = new URL(href);
            // the opening pages only show the logo and send on: tests/e2e/pwa.spec.ts has them
            if (url.origin === new URL(base).origin && !/^\/(api\/.*|family\/open|)$/.test(url.pathname))
              next.push(url.pathname + url.search);
          }
        } catch (e) {
          entry.error = String(e).slice(0, 200);
        }
      }
    };
    const pages = await Promise.all(Array.from({ length: 4 }, () => context.newPage()));
    await Promise.all(pages.map(visit));
    await Promise.all(pages.map((p) => p.close()));
  }
  return [...seen.values()];
}

for (const login of LOGINS) {
  test(`nothing scrolls sideways on a phone: ${login || "without a login"}`, async ({ page, context, baseURL }) => {
    test.setTimeout(SHOTS ? 900_000 : 300_000);
    if (login) await signIn(page, login);
    const folder = path.join(SHOTS ?? "", login.startsWith("family:") ? "family" : login.split("@")[0] || "public");
    if (SHOTS) mkdirSync(folder, { recursive: true });
    const start = login
      ? [new URL(page.url()).pathname, ...(login.startsWith("family:") ? [] : ["/portals", "/my"])]
      : ["/login", "/forgot-password", "/apply", "/apply/done?ref=JX5U-F8V2", "/family/sign-in", "/no-such-page"];
    const pages = await crawl(context, baseURL!, start, folder);
    if (SHOTS) writeFileSync(`${folder}.json`, JSON.stringify(pages, null, 1));
    expect(pages.length).toBeGreaterThan(login ? 5 : 3);
    expect(pages.filter((p) => p.wide.length || p.error).map((p) => [p.url, ...p.wide, p.error])).toEqual([]);
  });
}

test("the sheet of filters stays open while each choice applies, and drops what the choice rules out", async ({
  page,
}) => {
  await signIn(page, "admin@raiz.test");
  await page.goto("/fee-collection");
  const sheet = page.getByRole("group", { name: "Filters" });
  const pick = (name: string) => sheet.locator(`select[name=${name}]`);
  const param = (name: string) => new URL(page.url()).searchParams.get(name);
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await expect(sheet).toBeVisible();

  // a term drops the month (ADR-041)
  await pick("month").selectOption({ index: 1 });
  await expect.poll(() => param("month")).toBeTruthy();
  await expect(sheet).toBeVisible();
  await pick("term").selectOption("2");
  await expect.poll(() => param("term")).toBe("2");
  expect(param("month")).toBeNull();
  await expect(pick("month")).toHaveValue("");

  // another filter leaves the term as it is
  await pick("institution").selectOption({ label: "Raiz Learning Centre" });
  await expect.poll(() => param("institution")).toBeTruthy();
  expect(param("term")).toBe("2");
  await expect(pick("term")).toHaveValue("2");

  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Show results" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("link", { name: /^Term 2 ?, remove this filter$/ })).toBeVisible();
});
