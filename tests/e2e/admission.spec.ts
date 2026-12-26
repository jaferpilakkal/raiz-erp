import { expect, test, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import postgres from "postgres";
import sharp from "sharp";
import { PUBLIC_FORM_LIMIT } from "../../lib/applications/form-limit";
import { fillForm, parentForm, sendForm, signIn, signOut, submitForm, unlock } from "./helpers";

// Fictional local seed users (supabase/seed.sql), helpers in ./helpers. Run after `pnpm db:reset`.
const RUN = Date.now().toString(36); // names are unique per run so reruns never collide
let nth = 0;
const nextName = (label: string) => `E2E ${RUN} ${label} ${++nth}`;
// The rate limit keys on X-Forwarded-For (any string): a fresh value per run and per test, so reruns never share a window.
const ip = (n: number) => `e2e-${RUN}-${n}`;
const RLC = "22222222-2222-4222-8222-222222222222"; // Raiz Learning Centre (supabase/seed.sql)

test.describe.configure({ mode: "serial" });

const png = (w = 600, h = 600) =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#456" } })
    .png()
    .toBuffer();

const rows = (page: Page, q: string) =>
  page.goto(`/submissions?status=all&q=${encodeURIComponent(q)}`).then(() => page.getByTestId("submissions"));

test.describe("parent form on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, extraHTTPHeaders: { "x-forwarded-for": ip(1) } });

  test("refuses bad uploads, keeps what was typed, then confirms with a reference; nothing overflows", async ({
    page,
  }) => {
    const name = nextName("Phone");
    const call = page.getByRole("link", { name: "+971 50 000 0101" }); // Raiz Global's number (seed), on both parent pages
    await page.goto("/apply");
    await expect(call).toHaveAttribute("href", "tel:+971500000101");
    await expect(page.getByRole("link", { name: "+971 2 555 0102" })).toBeVisible(); // Raiz Learning Centre's own
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await fillForm(page, name, "Raiz Global");

    // tapping a question's text never changes its answer (the answers drive the fees)
    const transport = page.getByRole("group", { name: "Transportation required?" });
    await transport.getByLabel("Yes").check();
    await page.getByText("Transportation required?").click();
    await expect(transport.getByLabel("Yes")).toBeChecked();
    await transport.getByLabel("No").check();

    // a refusal is shown where the parent is looking: the message takes focus and scrolls into view
    await page.getByLabel("Mobile number").fill("50 000 000"); // a digit short
    await sendForm(page);
    await expect(page.getByTestId("form-error")).toBeFocused();
    await expect(page.getByTestId("form-error")).toBeInViewport();
    await expect(page.getByLabel("Mobile number")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("combobox", { name: "Country code" }).first()).toHaveValue("+971");
    await page.getByLabel("Mobile number").fill("50 000 0000");

    await page.setInputFiles('input[name="photo"]', {
      name: "x.png",
      mimeType: "image/png",
      buffer: Buffer.from("%PDF-1.7 not an image"),
    });
    await sendForm(page);
    await expect(page.getByTestId("form-error")).toContainText("JPEG, PNG or WebP");
    await expect(page.getByTestId("form-error")).toContainText("Choose the photo again");
    await expect(page.getByLabel("Name of the student")).toHaveValue(name); // typed values survive the refusal

    await page.setInputFiles('input[name="photo"]', {
      name: "big.png",
      mimeType: "image/png",
      buffer: Buffer.alloc(2_200_000, 1),
    });
    await sendForm(page);
    await expect(page.getByTestId("form-error")).toContainText("larger than 2 MB");

    await page.setInputFiles('input[name="photo"]', { name: "ok.png", mimeType: "image/png", buffer: await png() });
    await sendForm(page);
    await expect(page.getByTestId("reference")).toHaveText(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    await expect(call).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe("answers kept on the phone (owner, 13 Dec 2026)", () => {
  test.use({ viewport: { width: 375, height: 812 }, extraHTTPHeaders: { "x-forwarded-for": ip(6) } });
  const kept = (page: Page) => page.evaluate(() => localStorage.getItem("raiz-admission-form") ?? "");

  test("a half-filled form comes back, never with a file, and is gone once sent", async ({ page }) => {
    const name = nextName("Draft");
    await page.goto("/apply");
    await expect(page.getByText("Raiz Global: Pre-KG to KG 2.")).toBeVisible();
    await expect(page.getByText("Raiz Learning Centre: Grade 1 to Grade 9.")).toBeVisible();
    await expect(page.getByText("The admission letter and receipts go to this address.")).toBeVisible();
    // the areas are the chosen institution's own (ADR-048): none before one is chosen, and the answer goes with it
    const area = page.locator('select[name="areaId"]');
    const institution = page.locator('select[name="institutionId"]');
    await expect(area.locator("option")).toHaveText(["Choose…"]);
    await institution.selectOption({ label: "Raiz Global" });
    await area.selectOption({ label: "Baniyas" });
    await institution.selectOption({ label: "Raiz Learning Centre" });
    await expect(area).toHaveValue("");
    await expect(area.locator("option", { hasText: /^Baniyas$/ })).toHaveCount(1);
    await page.setInputFiles('input[name="photo"]', { name: "kept.png", mimeType: "image/png", buffer: await png() });
    await fillForm(page, name, "Raiz Learning Centre");
    await expect.poll(() => kept(page)).toContain("Villa 1, Street 2");
    expect(await kept(page)).not.toContain("kept.png");

    // closed right after the last letter: that answer is kept too
    await page.getByLabel("Name of the student").fill(`${name} Junior`);
    await page.reload();
    await expect(page.getByTestId("draft")).toBeVisible();
    await expect(page.getByLabel("Name of the student")).toHaveValue(`${name} Junior`);
    await expect(page.locator('select[name="gradeId"] option:checked')).toHaveText("Grade 3");
    await expect(page.getByLabel("New admission")).toBeChecked();

    await page.getByRole("button", { name: "Start again" }).click();
    await expect(page.getByLabel("Name of the student")).toHaveValue("");
    await expect(page.getByTestId("draft")).toHaveCount(0);
    expect(await kept(page)).toBe("");

    await fillForm(page, name, "Raiz Learning Centre");
    await expect.poll(() => kept(page)).toContain("Villa 1, Street 2");
    await sendForm(page);
    await expect(page.getByTestId("reference")).toBeVisible();
    await expect.poll(() => kept(page)).toBe("");
  });
});

test("two years open: the form asks School year and files it there; none open: it says the form is closed", async ({
  browser,
}) => {
  const name = nextName("Two years");
  const staff = await browser.newPage();
  await signIn(staff, "admin@raiz.test");
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip(7) } });
  const page = await ctx.newPage();
  const asks = page.getByLabel("School year");
  try {
    await parentForm(staff, "Raiz Learning Centre", "2026-2027", true);
    await page.goto("/apply");
    await fillForm(page, name, "Raiz Global");
    await expect(asks).toHaveCount(0); // Raiz Global has one year open
    await fillForm(page, name, "Raiz Learning Centre");
    await expect(asks).toHaveValue("");
    await page.getByRole("button", { name: "Review", exact: true }).click();
    await expect(page.getByRole("button", { name: "Confirm and submit" })).toBeHidden(); // it must be answered first
    await asks.selectOption({ label: "2026–2027" });
    await sendForm(page);
    await expect(page.getByTestId("reference")).toBeVisible();
    const sql = postgres(process.env.DATABASE_URL!);
    const [filed] = await sql<{ label: string; inst: string }[]>`
      select y.label, y.institution_id as inst from application a join academic_year y on y.id = a.academic_year_id
      where a.student_name = ${name}`;
    await sql.end();
    expect(filed).toEqual({ label: "2026-2027", inst: RLC });
    // it waits, so it is on Submissions though next year is the one being entered
    await expect((await rows(staff, name)).getByRole("link", { name, exact: true })).toBeVisible();

    await parentForm(staff, "Raiz Learning Centre", "2026-2027", false);
    await parentForm(staff, "Raiz Learning Centre", "2027-2028", false);
    await parentForm(staff, "Raiz Global", "2027-2028", false);
    await page.goto("/apply");
    await expect(page.getByText("The admission form is closed.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Review", exact: true })).toHaveCount(0);
  } finally {
    await parentForm(staff, "Raiz Learning Centre", "2026-2027", false);
    for (const institution of ["Raiz Learning Centre", "Raiz Global"] as const)
      await parentForm(staff, institution, "2027-2028", true);
  }
  await ctx.close();
  await staff.close();
});

test("the submission appears for exactly the right staff", async ({ browser }) => {
  // The previous test submitted "Phone" to Raiz Global; here we add a Raiz Learning Centre form beside it.
  const lcName = nextName("LC");
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip(2) } });
  const page = await ctx.newPage();
  await page.goto("/apply");
  await fillForm(page, lcName, "Raiz Learning Centre");
  await sendForm(page);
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
    await staff.goto("/dashboard/admission");
    await expect(staff.getByTestId("awaiting")).toBeVisible();
    // screen 2: the institution filter, like the column, is only for someone with more than one institution
    const filter = staff.getByTestId("institution-filter");
    await expect(filter).toHaveCount(institutionColumn ? 1 : 0);
    if (institutionColumn) {
      await filter.getByRole("link", { name: "Raiz Learning Centre", exact: true }).click();
      await expect(filter.getByRole("link", { name: "Raiz Learning Centre", exact: true })).toHaveAttribute(
        "aria-current",
        "page",
      );
      const cells = staff.getByTestId("awaiting").locator("tbody td:nth-child(2)");
      for (const c of await cells.all()) await expect(c).toHaveText("Raiz Learning Centre");
    } else {
      // a one-institution officer asking for another institution still sees only their own
      await staff.goto(`/dashboard/admission?institution=${RLC}`);
      await expect(staff.getByTestId("awaiting")).not.toContainText(email === "officer@raiz.test" ? lc : phone);
    }
    await signOut(staff);
  }
  await staff.close();
});

test("screen 2: a cut awaiting list says so, and its link keeps the chosen institution", async ({ browser, page }) => {
  // one real Raiz Learning Centre form, copied 20 times (fictional, new references), so that institution alone
  // has more forms waiting than the list's 6
  const name = await submitForm(browser, "admission", "Queue");
  const sql = postgres(process.env.DATABASE_URL!);
  try {
    await sql`insert into application select (jsonb_populate_record(null::application, to_jsonb(a) || jsonb_build_object(
        'id', gen_random_uuid(),
        'reference', upper(substr(md5(random()::text), 1, 4) || '-' || substr(md5(random()::text), 1, 4)),
        'student_name', a.student_name || ' copy ' || n))).*
      from application a, generate_series(1, 20) n where a.student_name = ${name}`;
    await signIn(page, "officer.both@raiz.test");
    await page.goto(`/dashboard/admission?institution=${RLC}`);
    const more = page.getByTestId("awaiting-more");
    await expect(more).toContainText(/^6 of \d+ shown/);
    expect(Number((await more.textContent())!.match(/of (\d+)/)![1])).toBeGreaterThanOrEqual(21);
    await expect(page.getByTestId("awaiting").locator("tbody tr")).toHaveCount(6);
    // the notice is there only while the institution has more than 6 waiting (Raiz Global's depend on the other tests)
    await page.goto("/dashboard/admission?institution=11111111-1111-4111-8111-111111111111");
    const waiting = Number(await page.locator("[data-value]").first().textContent());
    await expect(more).toHaveCount(waiting > 6 ? 1 : 0);
    // the fee cards' links, on Fee collection's dashboard, keep the chosen institution: the payments log opens narrowed
    // to it and says so
    await page.goto(`/dashboard/fees?institution=${RLC}`);
    await page.getByRole("link", { name: "Today in the payments log" }).click();
    await expect(page).toHaveURL(
      (u) => u.pathname === "/fee-collection/payments" && u.search === `?institution=${RLC}`,
    );
    await expect(page.getByRole("search", { name: "Payments" }).getByRole("listitem")).toContainText([
      "Raiz Learning Centre",
    ]);
    await page.goto(`/dashboard/admission?institution=${RLC}`);
    await more.getByRole("link", { name: "All forms awaiting approval" }).click();
    await expect(page).toHaveURL(
      (u) => u.pathname === "/submissions" && u.search === `?status=submitted&institution=${RLC}`,
    );
    await expect(page.getByRole("combobox", { name: "Institution" })).toHaveValue(RLC);
    await expect(page.getByRole("link", { name: /^Submitted/ })).toHaveAttribute("aria-current", "page");
    await signOut(page);
  } finally {
    await sql`delete from application where student_name like ${`${name} copy %`}`;
    await sql.end();
  }
});

test("the export holds only the caller's institutions", async ({ page }) => {
  await signIn(page, "officer@raiz.test");
  const res = await page.request.get(`/api/submissions/export?status=all&q=${encodeURIComponent(`E2E ${RUN}`)}`);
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
    await sendForm(page);
    await expect(page.getByTestId("reference")).toBeVisible();
    await signIn(page, "admin@raiz.test");
    await expect(await rows(page, name)).not.toContainText(name);
    await signOut(page);
  });
});

test.describe("burst", () => {
  test.use({ extraHTTPHeaders: { "x-forwarded-for": ip(10) } });

  test("the public form stops one address after the limit in ten minutes", async ({ page }) => {
    // start this address one form short of the limit, rather than send 50 forms (same key as lib/db/rate-limit.ts)
    const key = `apply:${createHash("sha256").update(ip(10)).digest("hex").slice(0, 32)}`;
    const sql = postgres(process.env.DATABASE_URL!);
    await sql`insert into rate_limit (key, window_start, hits) values (${key}, now(), ${PUBLIC_FORM_LIMIT.max - 1})
              on conflict (key) do update set window_start = now(), hits = excluded.hits`;
    await sql.end();
    const results: string[] = [];
    for (let i = 0; i < 2; i++) {
      await page.goto("/apply");
      await fillForm(page, nextName("Burst"), "Raiz Global");
      await sendForm(page);
      await expect(page.getByTestId("reference").or(page.getByTestId("form-error"))).toBeVisible();
      results.push((await page.getByTestId("reference").isVisible()) ? "accepted" : "refused");
    }
    expect(results).toEqual(["accepted", "refused"]); // the 50th is taken, the 51st refused
    await expect(page.getByTestId("form-error")).toContainText("Too many submissions");
  });
});

test("manual entry reuses the form, is limited to the officer's institutions and is saved", async ({ page }) => {
  await signIn(page, "officer@raiz.test");
  await page.goto("/submissions/new");
  const options = await page.locator('select[name="institutionId"]').locator("option").allTextContents();
  expect(options.filter((o) => o.startsWith("Raiz"))).toEqual(["Raiz Global"]); // not Raiz Learning Centre
  const name = nextName("Manual");
  await fillForm(page, name, "Raiz Global");
  // the current year is there beside the one open to parents, so the office says which
  await page.getByLabel("School year").selectOption({ label: "2027–2028" });
  await sendForm(page, "Confirm and save");
  await expect(page.getByRole("status")).toContainText("Form saved");
  await expect(await rows(page, name)).toContainText(name);

  // a crafted post for an institution outside the officer's scope is refused by the server, not just the dropdown
  await page.goto("/submissions/new");
  const crafted = nextName("Crafted");
  await fillForm(page, crafted, "Raiz Global");
  await page.getByLabel("School year").selectOption({ label: "2027–2028" });
  // changed after Review, as a crafted post would be: a change before it is undone by the form's own re-render
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.locator('select[name="institutionId"]').evaluate((s: HTMLSelectElement, id) => {
    s.add(new Option("x", id));
    s.value = id;
  }, RLC);
  await page.getByRole("button", { name: "Confirm and save" }).click();
  await expect(page.getByTestId("form-error")).toContainText("You cannot enter forms for that institution");
  await signOut(page);
});

test.describe("same as mobile and the review page (owner, 7 Dec 2026)", () => {
  test.use({ extraHTTPHeaders: { "x-forwarded-for": ip(4) } });

  test("a ticked WhatsApp follows its mobile; the review shows the answers and Change keeps them", async ({ page }) => {
    const name = nextName("Review");
    await page.goto("/apply");
    await fillForm(page, name, "Raiz Global");

    // a phone's label also holds its code picker, so the boxes are found by name
    const fatherMobile = page.locator('input[name="fatherMobile"]');
    const fatherWhatsapp = page.locator('input[name="fatherWhatsapp"]');
    await fatherMobile.fill("50 111 2222");
    await page.locator('input[name="fatherWhatsappSame"]').check();
    await expect(fatherWhatsapp).toHaveValue("50 111 2222");
    await expect(fatherWhatsapp).not.toBeEditable();
    await fatherMobile.fill("50 111 3333");
    await expect(fatherWhatsapp).toHaveValue("50 111 3333"); // follows as it is typed
    await page.locator('input[name="whatsappSame"]').check();
    await expect(page.getByLabel("WhatsApp number")).toHaveValue("50 000 0000");

    await page.getByRole("button", { name: "Review", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Check the form" })).toBeFocused();
    await expect(page.getByLabel("Name of the student")).toBeHidden();
    await expect(page.getByRole("region", { name: "Father" })).toContainText("+971 50 111 3333");
    const student = page.getByRole("region", { name: "Student details" });
    await expect(student).toContainText(name);
    await expect(student).toContainText("+971 50 000 0000");

    await student.getByRole("button", { name: "Change" }).click();
    await expect(page.getByLabel("Name of the student")).toBeFocused();
    await expect(fatherWhatsapp).toHaveValue("50 111 3333"); // nothing lost
    await page.getByLabel("Name of the student").fill(`${name} B`);
    await page.getByRole("button", { name: "Review", exact: true }).click();
    await expect(page.getByRole("region", { name: "Student details" })).toContainText(`${name} B`);
    await page.getByRole("button", { name: "Confirm and submit" }).click();
    await expect(page.getByTestId("reference")).toBeVisible();

    const sql = postgres(process.env.DATABASE_URL!);
    const [row] = await sql`select whatsapp, father_whatsapp from application where student_name = ${`${name} B`}`;
    await sql.end();
    expect(row).toEqual({ whatsapp: "+971500000000", father_whatsapp: "+971501113333" });
  });
});

const pdf = async (pages: number) => {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage([300, 400]);
  return Buffer.from(await d.save());
};

test.describe("documents (owner, 7 Dec 2026)", () => {
  test.use({ extraHTTPHeaders: { "x-forwarded-for": ip(5) } });

  test("a camera photo over 2 MB is shrunk in the browser: the document is sent, the student photo swapped", async ({
    page,
  }) => {
    // a smooth 3000 × 2000 picture, like a phone camera's: over 2 MB as a PNG, well under once redrawn as a JPEG
    const pattern = Buffer.from(Array.from({ length: 300 * 200 * 3 }, (_, i) => (i * 7919) % 251));
    const camera = await sharp(pattern, { raw: { width: 300, height: 200, channels: 3 } })
      .resize(3000, 2000)
      .png()
      .toBuffer();
    expect(camera.length).toBeGreaterThan(2 * 1024 * 1024);
    await page.goto("/apply");

    // without the shrink the browser refuses it (over 2 MB) before it is sent
    await page.setInputFiles("#doc-passport", { name: "camera.png", mimeType: "image/png", buffer: camera });
    await expect(page.getByRole("button", { name: "Remove camera.png from Passport" })).toBeVisible();
    await expect(page.locator("#doc-passport-note")).not.toContainText("camera.png");

    const photo = page.locator('input[name="photo"]');
    await photo.setInputFiles({ name: "camera.png", mimeType: "image/png", buffer: camera });
    await expect
      .poll(() => photo.evaluate((i: HTMLInputElement) => [i.files?.[0]?.type, (i.files?.[0]?.size ?? 0) < 2 ** 21]))
      .toEqual(["image/jpeg", true]);
  });

  test("each file goes up as it is chosen, two at most; the review lists them; staff open and add on screen 5", async ({
    page,
  }) => {
    const name = nextName("Documents");
    await page.goto("/apply");
    await fillForm(page, name, "Raiz Learning Centre");
    await expect(page.getByText("Sponsor's Emirates ID (optional)")).toBeVisible();

    // the Emirates ID's front as a photo and its back as a PDF: both kept, and no third file box
    await page.setInputFiles("#doc-emiratesId", [
      { name: "front.png", mimeType: "image/png", buffer: await png(2400, 1600) },
      { name: "back.pdf", mimeType: "application/pdf", buffer: await pdf(1) },
    ]);
    await expect(page.getByRole("button", { name: "Remove back.pdf from Emirates ID" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove front.png from Emirates ID" })).toBeVisible();
    await expect(page.locator("#doc-emiratesId")).toHaveCount(0);

    // a file that is neither a photo nor a PDF is refused where it was chosen
    await page.setInputFiles("#doc-passport", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    await expect(page.locator("#doc-passport-note")).toContainText("notes.txt: The file must be a photo");
    await page.setInputFiles("#doc-passport", {
      name: "passport.pdf",
      mimeType: "application/pdf",
      buffer: await pdf(2),
    });
    await expect(page.getByRole("button", { name: "Remove passport.pdf from Passport" })).toBeVisible();

    await page.getByRole("button", { name: "Review", exact: true }).click();
    const listed = page.getByRole("region", { name: "Documents" });
    await expect(listed).toContainText("front.png, back.pdf");
    await expect(listed).toContainText("passport.pdf");
    await page.getByRole("button", { name: "Confirm and submit" }).click();
    await expect(page.getByTestId("reference")).toBeVisible();

    await signIn(page, "officer.lc@raiz.test");
    await page.goto(`/submissions?status=all&q=${encodeURIComponent(name)}`);
    await page.getByRole("link", { name, exact: true }).click();
    const docs = page.locator("section[data-unlocked]", {
      has: page.getByRole("heading", { name: "Documents", exact: true }),
    });
    await expect(docs.getByRole("link", { name: "Open PDF" })).toHaveCount(2);
    // the signed link serves the joined PDF from the private bucket: the photo and the PDF, one page each
    const joined = await page.request.get(
      (await docs.getByRole("link", { name: "Open PDF" }).first().getAttribute("href"))!,
    );
    expect(joined.headers()["content-type"]).toContain("application/pdf");
    expect((await PDFDocument.load(await joined.body())).getPageCount()).toBe(2);

    await unlock(page, docs);
    await docs
      .locator("#doc-other")
      .setInputFiles({ name: "letter.pdf", mimeType: "application/pdf", buffer: await pdf(1) });
    await expect(docs.getByRole("button", { name: "Remove letter.pdf from Other" })).toBeVisible();
    await docs.getByRole("button", { name: "Save" }).click();
    await expect(docs.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    await expect(docs.getByRole("link", { name: "Open PDF" })).toHaveCount(3);
    await signOut(page);
  });
});
