import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

// Fictional local seed users (supabase/seed.sql). Run after `pnpm db:reset`.
const PASSWORD = "Test-pass-12345";
const RUN = Date.now().toString(36); // names are unique per run so reruns never collide
let nth = 0;
const nextName = (label: string) => `E2E ${RUN} ${label} ${++nth}`;
// The rate limit keys on X-Forwarded-For (any string): a fresh value per run and per test, so reruns never share a window.
const ip = (n: number) => `e2e-${RUN}-${n}`;
const RLC = "22222222-2222-4222-8222-222222222222"; // Raiz Learning Centre (supabase/seed.sql)

test.describe.configure({ mode: "serial" });

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(page.getByTestId("dashboard-shell")).toBeVisible();
}
const signOut = async (page: Page) => {
  await page.click('button:has-text("Sign out")');
  await expect(page).toHaveURL(/\/login/);
};

/** Fills every required field. institution: "Raiz Global" (KG-1) or "Raiz Learning Centre" (GRADE-3). */
async function fillForm(page: Page, name: string, institution: "Raiz Global" | "Raiz Learning Centre") {
  await page.locator('select[name="institutionId"]').selectOption({ label: institution });
  await page
    .locator('select[name="gradeId"]')
    .selectOption({ label: institution === "Raiz Global" ? "KG-1" : "GRADE-3" });
  await page.getByLabel("New admission").check();
  await page.getByLabel("Name of the student").fill(name);
  await page.getByLabel("Date of birth").fill("2019-04-05");
  await page.getByLabel("Gender").selectOption("girl");
  await page.getByLabel("Nationality & state").fill("Indian, Kerala");
  await page.getByLabel("Email ID").first().fill("parent@example.com");
  await page.getByLabel("Mobile number").fill("+971 50 000 0000");
  await page.getByLabel("Name of the father").fill("Fictional Father");
  await page.locator('select[name="areaId"]').selectOption({ label: "Baniyas" });
  await page.getByLabel("Villa details").fill("Villa 1, Street 2");
}

const png = (w = 600, h = 600) =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#456" } })
    .png()
    .toBuffer();

const rows = (page: Page, q: string) =>
  page.goto(`/submissions?q=${encodeURIComponent(q)}`).then(() => page.getByTestId("submissions"));

test.describe("parent form on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, extraHTTPHeaders: { "x-forwarded-for": ip(1) } });

  test("refuses bad uploads, keeps what was typed, then confirms with a reference; nothing overflows", async ({
    page,
  }) => {
    const name = nextName("Phone");
    await page.goto("/apply");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await fillForm(page, name, "Raiz Global");

    // tapping a question's text never changes its answer (the answers drive the fees)
    const transport = page.getByRole("group", { name: "Transportation required?" });
    await transport.getByLabel("Yes").check();
    await page.getByText("Transportation required?").click();
    await expect(transport.getByLabel("Yes")).toBeChecked();
    await transport.getByLabel("No").check();

    // a refusal is shown where the parent is looking: the message takes focus and scrolls into view
    await page.getByLabel("Mobile number").fill("050 000 0000");
    await page.getByRole("button", { name: "Submit admission form" }).click();
    await expect(page.getByTestId("form-error")).toBeFocused();
    await expect(page.getByTestId("form-error")).toBeInViewport();
    await expect(page.getByLabel("Mobile number")).toHaveAttribute("aria-invalid", "true");
    await page.getByLabel("Mobile number").fill("+971 50 000 0000");

    await page.setInputFiles('input[name="photo"]', {
      name: "x.png",
      mimeType: "image/png",
      buffer: Buffer.from("%PDF-1.7 not an image"),
    });
    await page.getByRole("button", { name: "Submit admission form" }).click();
    await expect(page.getByTestId("form-error")).toContainText("JPEG, PNG or WebP");
    await expect(page.getByTestId("form-error")).toContainText("Choose the photo again");
    await expect(page.getByLabel("Name of the student")).toHaveValue(name); // typed values survive the refusal

    await page.setInputFiles('input[name="photo"]', {
      name: "big.png",
      mimeType: "image/png",
      buffer: Buffer.alloc(2_200_000, 1),
    });
    await page.getByRole("button", { name: "Submit admission form" }).click();
    await expect(page.getByTestId("form-error")).toContainText("larger than 2 MB");

    await page.setInputFiles('input[name="photo"]', { name: "ok.png", mimeType: "image/png", buffer: await png() });
    await page.getByRole("button", { name: "Submit admission form" }).click();
    await expect(page.getByTestId("reference")).toHaveText(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test("the submission appears for exactly the right staff", async ({ browser }) => {
  // The previous test submitted "Phone" to Raiz Global; here we add a Raiz Learning Centre form beside it.
  const lcName = nextName("LC");
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip(2) } });
  const page = await ctx.newPage();
  await page.goto("/apply");
  await fillForm(page, lcName, "Raiz Learning Centre");
  await page.getByRole("button", { name: "Submit admission form" }).click();
  await expect(page.getByTestId("reference")).toBeVisible();
  await ctx.close();

  const staff = await browser.newPage();
  const phone = `E2E ${RUN} Phone`;
  const lc = `E2E ${RUN} LC`;
  const cases: [email: string, sees: string[], hides: string[], institutionColumn: boolean][] = [
    ["admin@raiz.test", [phone, lc], [], true],
    ["officer@raiz.test", [phone], [lc], false], // Raiz Global only
    ["officer.lc@raiz.test", [lc], [phone], false], // Raiz Learning Centre only
    ["officer.both@raiz.test", [phone, lc], [], true],
  ];
  for (const [email, sees, hides, institutionColumn] of cases) {
    await signIn(staff, email);
    const table = await rows(staff, `E2E ${RUN}`);
    for (const s of sees) await expect(table).toContainText(s);
    for (const h of hides) await expect(table).not.toContainText(h);
    await expect(table.getByRole("columnheader", { name: "Institution" })).toHaveCount(institutionColumn ? 1 : 0);
    // the valid photo was stored, so "Photo missing" is not flagged on the phone form
    if (sees.includes(phone))
      await expect(table.getByRole("row", { name: new RegExp(phone) })).not.toContainText("Photo missing");
    if (sees.includes(lc))
      await expect(table.getByRole("row", { name: new RegExp(lc) })).toContainText("Photo missing");
    await staff.goto("/dashboard");
    await expect(staff.getByTestId("awaiting")).toBeVisible();
    await signOut(staff);
  }
  await staff.close();
});

test("the export holds only the caller's institutions", async ({ page }) => {
  await signIn(page, "officer@raiz.test");
  const res = await page.request.get(`/api/submissions/export?q=${encodeURIComponent(`E2E ${RUN}`)}`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
  const csv = await res.text();
  expect(csv).toContain(`E2E ${RUN} Phone`);
  expect(csv).not.toContain(`E2E ${RUN} LC`);
  await signOut(page);
  expect((await page.request.get("/api/submissions/export")).status()).toBe(401);
});

test("a coordinator has no submissions page and cannot export", async ({ page }) => {
  await signIn(page, "coordinator@raiz.test");
  expect((await page.goto("/submissions"))?.status()).toBe(404);
  expect((await page.request.get("/api/submissions/export")).status()).toBe(403);
  await signOut(page);
});

test.describe("abuse protection", () => {
  test.use({ extraHTTPHeaders: { "x-forwarded-for": ip(3) } });

  test("a bot that fills the hidden field is told 'received' but nothing is stored", async ({ page }) => {
    const name = nextName("Bot");
    await page.goto("/apply");
    await fillForm(page, name, "Raiz Global");
    await page.locator('input[name="website"]').evaluate((el: HTMLInputElement) => (el.value = "http://spam.example"));
    await page.getByRole("button", { name: "Submit admission form" }).click();
    await expect(page.getByTestId("reference")).toBeVisible();
    await signIn(page, "admin@raiz.test");
    await expect(await rows(page, name)).not.toContainText(name);
    await signOut(page);
  });
});

test.describe("burst", () => {
  test.use({ extraHTTPHeaders: { "x-forwarded-for": ip(10) } });

  test("the public form stops one address after ten submissions in ten minutes", async ({ page }) => {
    let refused = 0;
    let accepted = 0;
    for (let i = 0; i < 13; i++) {
      await page.goto("/apply");
      await fillForm(page, nextName("Burst"), "Raiz Global");
      await page.getByRole("button", { name: "Submit admission form" }).click();
      await expect(page.getByTestId("reference").or(page.getByTestId("form-error"))).toBeVisible();
      if (await page.getByTestId("reference").isVisible()) accepted++;
      else {
        await expect(page.getByTestId("form-error")).toContainText("Too many submissions");
        refused++;
      }
    }
    expect(accepted).toBe(10);
    expect(refused).toBe(3);
  });
});

test("manual entry reuses the form, is limited to the officer's institutions and is saved", async ({ page }) => {
  await signIn(page, "officer@raiz.test");
  await page.goto("/submissions/new");
  const options = await page.locator('select[name="institutionId"]').locator("option").allTextContents();
  expect(options.filter((o) => o.startsWith("Raiz"))).toEqual(["Raiz Global"]); // not Raiz Learning Centre
  const name = nextName("Manual");
  await fillForm(page, name, "Raiz Global");
  await page.getByRole("button", { name: "Save form" }).click();
  await expect(page.getByRole("status")).toContainText("Form saved");
  await expect(await rows(page, name)).toContainText(name);

  // a crafted post for an institution outside the officer's scope is refused by the server, not just the dropdown
  await page.goto("/submissions/new");
  const crafted = nextName("Crafted");
  await fillForm(page, crafted, "Raiz Global");
  await page.locator('select[name="institutionId"]').evaluate((s: HTMLSelectElement, id) => {
    s.add(new Option("x", id));
    s.value = id;
  }, RLC);
  await page.getByRole("button", { name: "Save form" }).click();
  await expect(page.getByTestId("form-error")).toContainText("You cannot enter forms for that institution");
  await signOut(page);
});
