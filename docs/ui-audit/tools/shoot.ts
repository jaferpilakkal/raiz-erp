// The app's clock, its start and its pictures at three sizes, for hr.ts and books.ts (capture-hr.sh).
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type Page } from "@playwright/test";

if (!/@(127\.0\.0\.1|localhost):/.test(process.env.DATABASE_URL ?? "")) throw new Error("local database only");
const OUT = process.argv[2];
const BASE = "http://localhost:3100";
export const PASSWORD = "Test-pass-12345"; // supabase/seed.sql, local only
export const on = (day: string) => void (process.env.CLOCK = `${day}T06:00:00Z`);

const SIZES = { "1440": [1440, 900], "375": [375, 812], "1536x600": [1536, 600] } as const;
let app: ChildProcess | undefined;
export async function start(day: string) {
  app?.kill("SIGKILL");
  on(day);
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "3100"], { stdio: "ignore", env: process.env }); // prettier-ignore
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${BASE}/login`).then((r) => r.ok, () => false)) return; // prettier-ignore
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("the app did not start");
}

export type Shot = [name: string, url: string, prep?: (page: Page) => Promise<unknown>];
export const open = (name: string) => async (page: Page) => {
  await page.getByRole("switch", { name: `Unlock ${name}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Unlock", exact: true }).click();
  await page.waitForSelector('section[data-unlocked="true"] form');
  await page.locator('section[data-unlocked="true"]').first().scrollIntoViewIfNeeded();
};

export async function shoot(email: string, shots: Shot[]) {
  const browser = await chromium.launch();
  for (const [size, [width, height]] of Object.entries(SIZES)) {
    mkdirSync(path.join(OUT, size), { recursive: true });
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(15_000);
    await page.clock.setFixedTime(new Date(process.env.CLOCK!));
    page.on("pageerror", (e) => console.log("PAGE ERROR", page.url(), String(e).slice(0, 200)));
    page.on("response", (r) => r.status() >= 400 && console.log("HTTP", r.status(), r.url()));
    await page.goto(`${BASE}/login`);
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL((u) => !u.pathname.startsWith("/login"));
    for (const [name, url, prep] of shots)
      try {
        await page.goto(BASE + url, { waitUntil: "networkidle" });
        await prep?.(page);
        await page.waitForTimeout(300);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        await page.screenshot({ path: path.join(OUT, size, `${name}.png`), fullPage: size !== "1536x600" && !url.includes("dialog") });
        console.log(wide > 1 ? `WIDE by ${wide}` : "ok", size, name, page.url().replace(BASE, ""));
      } catch (e) {
        console.log("FAIL", size, name, String(e).slice(0, 300));
      } // prettier-ignore
    await page.close();
  }
  await browser.close();
}

/** Runs the script, and stops the app it started whatever happens. */
export const run = (main: () => Promise<void>) =>
  main().then(
    () => stop(0),
    (e) => {
      console.error(e);
      stop(1);
    },
  );
function stop(code: number): never {
  app?.kill("SIGKILL");
  process.exit(code);
}
