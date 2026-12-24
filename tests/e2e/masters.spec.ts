import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";
import { parentForm, signIn, unlock } from "./helpers";

// an institution's record shows a map: its squares are not asked of OpenStreetMap by a test
test.beforeEach(({ page }) => page.route("https://tile.openstreetmap.org/**", (route) => route.abort()));

const RZG = "11111111-1111-4111-8111-111111111111";
const RLC = "22222222-2222-4222-8222-222222222222";

const section = (page: Page, title: RegExp) =>
  page.locator("section", { has: page.getByRole("heading", { name: title }) });

test("super admin adds a fee type column and an amount; each section relocks on save", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  await page.goto(`/masters/fees?inst=${RLC}`);

  const name = `Club ${Date.now()}`; // selected fee type: no student pays it until an officer adds it
  const types = section(page, /^Fee types$/);
  await unlock(page, types);
  await types.getByRole("button", { name: "New fee type" }).click();
  await types.getByLabel("Name").fill(name);
  await types.getByLabel("Monthly").check();
  await types.getByLabel(/Selected students only/).check();
  await types.getByLabel("Chosen grades").check();
  await types.getByLabel("Grade 8").check();
  await types.getByLabel("Amount (AED)").fill("40");
  await types.getByRole("button", { name: "Save" }).click();
  await expect(types.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(types.getByRole("cell", { name, exact: true })).toBeVisible();

  const fees = section(page, /^Fees by grade$/);
  await expect(fees.getByRole("columnheader", { name: new RegExp(name) })).toBeVisible();
  await unlock(page, fees);
  // the new type's one amount went to the grade chosen with it, no other (owner, 7 Dec 2026)
  await expect(fees.getByLabel(`${name} Grade 8`)).toHaveValue("40");
  await expect(fees.getByLabel(`${name} Grade 9`)).toHaveValue("");
  await fees.getByLabel(`${name} Grade 9`).fill("50");
  await fees.getByRole("button", { name: "Save" }).click();
  await expect(fees.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  const grade9 = page.getByTestId("fee-table").getByRole("row", { name: /Grade 9/ });
  await expect(grade9).toContainText("50");
  await expect(grade9).toContainText("6,800");
});

test("an amount that is not whole dirhams is refused and the section stays unlocked", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  await page.goto(`/masters/fees?inst=${RLC}`);
  const fees = section(page, /^Fees by grade$/);
  await unlock(page, fees);
  await fees.getByLabel("Tuition New admission Grade 1").fill("6,500");
  await fees.getByRole("button", { name: "Save" }).click();
  await expect(fees.getByRole("alert")).toHaveText("Whole dirhams only");
  await expect(fees.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await fees.getByRole("button", { name: "Cancel" }).click();
  await expect(fees.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("fee-table").getByRole("row", { name: /Grade 1\b/ })).toContainText("6,500");
});

test("each institution's years are its own box: first and last day, the parent form tick, Current worked out", async ({
  page,
}) => {
  await signIn(page, "admin@raiz.test");
  const lc = section(page, /^Academic years · Raiz Learning Centre$/);
  const global = section(page, /^Academic years · Raiz Global$/);
  const row = (box: typeof lc) => box.getByRole("row").filter({ hasText: "2027–2028" });
  for (const [box, id] of [
    [global, RZG],
    [lc, RLC],
  ] as const) {
    await page.goto(`/masters?id=${id}`);
    await expect(box.getByRole("columnheader")).toHaveText([
      "Year",
      "First day",
      "Last day",
      "Terms start",
      "Billed months",
      "Parent form",
      "Fees",
      "Re-registration",
      "Now",
    ]);
    await expect(row(box)).toContainText("1 Apr · 1 Sep · 1 Jan");
    await expect(row(box)).toContainText("10 · Apr–Jun, Sep–Mar");
    await expect(row(box)).toContainText("Open");
    await expect(box.getByText("Current", { exact: true })).toHaveCount(1); // worked out from today, never two
  }

  // a year that overlaps another of the same institution is refused by name, and the box stays unlocked
  await unlock(page, lc);
  const typed = lc.getByRole("row").filter({ has: page.locator('input[value="2027-2028"]') });
  await typed.getByLabel("First day").fill("2027-03-01");
  // the billed months stay the same ones: the March before them is there to tick, and is not ticked by itself
  const ticks = lc.getByRole("group", { name: "Billed months · 2027–2028" });
  await expect(ticks.getByLabel("Mar", { exact: true })).not.toBeChecked();
  await expect(ticks.getByLabel("Mar 2028", { exact: true })).toBeChecked();
  await lc.getByRole("button", { name: "Save" }).click();
  await expect(lc.getByRole("alert")).toContainText("2026–2027 and 2027–2028 overlap");
  await expect(lc.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await lc.getByRole("button", { name: "Cancel" }).click();

  // terms follow each other: Term 3 cannot start before Term 2
  await unlock(page, lc);
  await typed.getByLabel("Term 2 starts · 2027–2028").selectOption("2028-02");
  await lc.getByRole("button", { name: "Save" }).click();
  await expect(lc.getByRole("alert")).toContainText("2027–2028: tick its billed months");
  await lc.getByRole("button", { name: "Cancel" }).click();

  // closed for one institution: the other's tick is as it was
  await parentForm(page, "Raiz Global", "2027-2028", false);
  try {
    await expect(row(global)).toContainText("Closed");
    await page.goto(`/masters?id=${RLC}`);
    await expect(row(lc)).toContainText("Open");
  } finally {
    await parentForm(page, "Raiz Global", "2027-2028", true);
  }
});

test("screen 10 shows one institution at a time; a grade and an area renamed there leave the other's alone", async ({
  page,
}) => {
  await signIn(page, "admin@raiz.test");
  await page.goto(`/masters?id=${RZG}`);
  for (const gone of ["Programs", "Grades", "Academic years"])
    await expect(page.getByRole("link", { name: gone, exact: true })).toHaveCount(0); // boxes of the page now, not tabs
  const programs = section(page, /^Programs & grades · Raiz Global$/);
  const areas = section(page, /^Transport areas · Raiz Global$/);
  await expect(programs.getByRole("row", { name: /^Raiz Buds/ })).toContainText("KG 2");
  await expect(programs).not.toContainText("Raiz Junior Scholar");
  await expect(areas).toContainText("Areas (8)");
  await expect(page.getByRole("heading", { name: /· Raiz Learning Centre$/ })).toHaveCount(0);

  const rename = async (box: typeof areas, label: string, from: string, to: string) => {
    await unlock(page, box);
    await box.locator(`input[aria-label="${label}"][value="${from}"]`).fill(to);
    await box.getByRole("button", { name: "Save" }).click();
    await expect(box.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  };
  await rename(areas, "Area", "Baniyas", "Baniyas East");
  try {
    await expect(areas).toContainText("Baniyas East");
    await rename(programs, "Grade", "KG-2", "KG-2B");
    await expect(programs).toContainText("KG-2B");
    await page.goto(`/masters?id=${RLC}`);
    const theirs = section(page, /^Transport areas · Raiz Learning Centre$/);
    await expect(theirs).toContainText("Baniyas ·");
    await expect(section(page, /^Programs & grades · Raiz Learning Centre$/)).toContainText("Grade 9");
  } finally {
    await page.goto(`/masters?id=${RZG}`);
    await rename(areas, "Area", "Baniyas East", "Baniyas");
    if (await programs.getByText("KG-2B").count()) await rename(programs, "Grade", "KG-2B", "KG-2");
  }
});

test("an academic coordinator cannot open masters", async ({ page }) => {
  await signIn(page, "coordinator@raiz.test");
  await expect(page.getByRole("link", { name: "Masters" })).toHaveCount(0);
  const res = await page.goto("/masters/fees");
  expect(res?.status()).toBe(404);
  await expect(page.getByText("AED per grade")).toHaveCount(0);
});

test("super admin sets a logo and letterhead behind the switch; an SVG is refused", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  await page.goto(`/masters?id=${RZG}`);
  const inst = section(page, /^Raiz Global$/);
  // a plain fictional image, uncompressed so it is about 1.9 MB: within the 2 MB limit, and logo plus letterhead
  // in one save are larger than one 2 MB file (Codex round 1). Same bytes every run, so the stored file is the same.
  const png = await sharp({ create: { width: 900, height: 700, channels: 3, background: "#dfe9e2" } })
    .png({ compressionLevel: 0 })
    .toBuffer();
  expect(png.length).toBeGreaterThan(1.8 * 1024 * 1024);

  await unlock(page, inst);
  await inst.locator('input[name="letterhead"]').setInputFiles({
    name: "letterhead.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"),
  });
  await inst.getByRole("button", { name: "Save" }).click();
  await expect(inst.getByRole("alert")).toHaveText("The letterhead must be a JPEG, PNG or WebP image.");
  await expect(inst.getByRole("switch")).toHaveAttribute("aria-checked", "true");

  await inst
    .locator('input[name="letterhead"]')
    .setInputFiles({ name: "letterhead.png", mimeType: "image/png", buffer: png });
  await inst.locator('input[name="logo"]').setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });
  await inst.getByRole("button", { name: "Save" }).click();
  await expect(inst.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(inst.getByRole("img", { name: "Raiz Global letterhead" })).toBeVisible();
  await expect(inst.getByRole("img", { name: "Raiz Global logo" })).toBeVisible();
});

test("each institution has its own phone number, changed behind the switch and shown to parents", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  const inst = section(page, /^Raiz Global$/);
  const save = async (typed: string) => {
    await page.goto(`/masters?id=${RZG}`);
    await unlock(page, inst);
    await inst.getByLabel("Phone number").fill(typed);
    await inst.getByRole("button", { name: "Save" }).click();
  };
  await save("12345");
  await expect(inst.getByRole("alert")).toHaveText("Enter the UAE phone number, like 50 000 0000 or 2 000 0000");
  try {
    await save("50 000 0199");
    await expect(inst.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    await expect(inst).toContainText("+971 50 000 0199");
    await page.goto("/apply");
    await expect(page.getByRole("link", { name: "+971 50 000 0199" })).toHaveAttribute("href", "tel:+971500000199");
    await expect(page.getByRole("link", { name: "+971 2 555 0102" })).toBeVisible(); // the other one is untouched
  } finally {
    await save("50 000 0101"); // the seed's
    await expect(inst.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  }
});

test("the Receipts box: RLC's TRN and IBAN behind the switch, each institution's Next, one format for both kinds refused", async ({
  page,
}) => {
  await signIn(page, "admin@raiz.test");
  await page.goto(`/masters?id=${RZG}`);
  await expect(section(page, /^Receipts$/)).toContainText(/RZG-T[1-3]-\d{4}-0001/);

  await page.goto(`/masters?id=${RLC}`);
  const box = section(page, /^Receipts$/);
  await expect(box).toContainText(/RLC-T[1-3]-\d{4}-0001/);
  await unlock(page, box);
  const format = box.getByLabel(/^Receipt number format/);
  await format.fill("RLC-CN-{YYYY}-{NNN}");
  await box.getByRole("button", { name: "Save" }).click();
  await expect(box.getByRole("alert")).toContainText("Receipts and credit notes need different formats.");
  await expect(box.getByRole("switch")).toHaveAttribute("aria-checked", "true");

  await format.fill("RLC-T{T}-{YYYY}-{NNNN}");
  await box.getByLabel("TRN").fill("100 2345 6789 0003"); // fictional, as F7's example
  await box.getByLabel("IBAN").fill("AE07 0331 2345 6789 0123 456"); // the standard example IBAN
  await box.getByRole("button", { name: "Save" }).click();
  await expect(box.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(box).toContainText("100 2345 6789 0003");
  await expect(box).toContainText("AE07 0331 2345 6789 0123 456");
  await expect(box).toContainText(/RLC-T[1-3]-\d{4}-0001/);
});

test("Staff access offers the four roles per institution and the Super Admin tick", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  await page.goto("/masters/staff");
  const invite = section(page, /^Invite staff$/);
  await expect(invite.getByLabel("Super Admin")).toBeVisible();
  for (const institution of ["Raiz Global", "Raiz Learning Centre"]) {
    const line = invite.getByRole("group", { name: institution });
    for (const role of ["Institution Admin", "Admission Officer", "Academic Coordinator", "Accountant"])
      await expect(line.getByLabel(role)).toHaveCount(1);
  }
  // the person whose roles are open is marked in the list
  const person = page
    .getByRole("table", { name: "Staff access" })
    .getByRole("row")
    .filter({ hasText: "Demo Officer (Both)" });
  await expect(person).not.toHaveAttribute("aria-current", "true");
  await person.getByRole("link").click();
  await expect(person).toHaveAttribute("aria-current", "true");
});

test("Copy fees from asks once in the app's dialog; cancel copies nothing", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  await page.goto(`/masters/fees?inst=${RLC}`);
  const copy = page.getByTestId("copy-fees");
  await copy.getByRole("button", { name: "Copy fees from another institution" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Copy fees?" });
  await expect(dialog).toContainText("Raiz Global");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(copy.getByRole("alert")).toHaveCount(0); // nothing was sent

  // confirming sends it: this centre already has fees, so it is refused and nothing is copied
  await copy.getByRole("button", { name: "Copy fees from another institution" }).click();
  const again = page.getByRole("alertdialog", { name: "Copy fees?" });
  await expect(again.getByRole("combobox", { name: "Copy fees from" })).toBeVisible();
  await again.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(copy.getByRole("alert")).toContainText("already has fees");
});

test("School years shows each year's fees; a next year that has them is not started again (Y1)", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  await page.goto(`/masters?id=${RLC}`);
  const box = section(page, /^Academic years · Raiz Learning Centre$/);
  await expect(box.getByRole("columnheader", { name: "Fees", exact: true })).toBeVisible();
  await expect(box.getByRole("columnheader", { name: "Re-registration" })).toBeVisible();
  await expect(box.getByRole("row", { name: /^2027–2028/ })).toContainText("Set");
  // the seed's next year already has its fees (or there is none after it), so there is nothing to start
  await expect(box.getByRole("button", { name: /^Start the fees of/ })).toHaveCount(0);
});

test("the Next grade box: a grade's next is picked behind the switch; KG 2 moves to the other institution", async ({
  page,
}) => {
  await signIn(page, "admin@raiz.test");
  await page.goto(`/masters?id=${RZG}`);
  const box = section(page, /^Next grade · Raiz Global$/);
  await expect(box.getByRole("row", { name: /^KG 2/ })).toContainText("Grade 1 · Raiz Learning Centre");
  await expect(box.getByRole("row", { name: /^KG 2/ })).toContainText("keeps the admission number for life");

  const pick = async (label: string) => {
    await unlock(page, box);
    await box.getByLabel("Next year for Pre-KG").selectOption({ label });
    await box.getByRole("button", { name: "Save" }).click();
    await expect(box.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  };
  try {
    await pick("Leaves (Alumni)");
    await expect(box.getByRole("row", { name: /^Pre-KG/ })).toContainText("Leaves (Alumni)");
  } finally {
    await pick("KG 1");
  }
});

test("a grade is switched off behind the programs switch and on again", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  await page.goto(`/masters?id=${RLC}`);
  const programs = section(page, /^Programs & grades · Raiz Learning Centre$/);
  const inUse = async (on: boolean) => {
    await unlock(page, programs);
    await programs.getByLabel("Grade 9 in use").setChecked(on);
    await programs.getByRole("button", { name: "Save" }).click();
    await expect(programs.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  };
  await inUse(false);
  try {
    await expect(programs.getByText("Not in use")).toHaveCount(1);
  } finally {
    await page.goto(`/masters?id=${RLC}`);
    await inUse(true);
  }
  await expect(programs.getByText("Not in use")).toHaveCount(0);
});

test("the institution admin reads the academic years and opens re-registration from the next one (Y1)", async ({
  page,
}) => {
  const sql = postgres(process.env.DATABASE_URL!);
  const years = [crypto.randomUUID(), crypto.randomUUID()];
  const day = (from: number) => new Date(Date.now() + from * 86_400_000).toISOString().slice(0, 10);
  try {
    for (const [i, institutionId] of [RLC, RZG].entries()) {
      await sql`insert into academic_year (id, institution_id, label, start_date, end_date, term_months)
        values (${years[i]!}, ${institutionId}, '2028-2029', '2028-04-01', '2029-03-31', '{7,480,3584}')`;
      await sql`insert into tuition_rate (institution_id, academic_year_id, program_id, grade_id, annual_new, annual_rereg)
        select institution_id, ${years[i]!}, program_id, id, 1000, 900 from grade where institution_id = ${institutionId}`;
    }
    await signIn(page, "admin.lc@raiz.test");
    await page.goto(`/masters?id=${RLC}`);
    const box = section(page, /^Academic years · Raiz Learning Centre$/);
    await expect(box.getByRole("switch")).toHaveCount(0);
    const row = box.getByRole("row", { name: /^2028–2029/ });
    await row.getByRole("link", { name: "Open re-registration" }).click();

    const dialog = page.getByRole("dialog", { name: /^Open re-registration for 2028/ });
    await expect(dialog).toContainText("asked for");
    await dialog.getByLabel("First day").fill(day(10));
    await dialog.getByLabel("Last day").fill(day(5));
    await dialog.getByRole("button", { name: "Open re-registration" }).click();
    await expect(dialog.getByRole("alert")).toContainText("The last day cannot be before the first.");

    await dialog.getByLabel("Last day").fill(day(20));
    await dialog.getByRole("button", { name: "Open re-registration" }).click();
    await expect(dialog).toBeHidden();
    await expect(row).toContainText(" to ");
    await expect(row.getByRole("link", { name: "Change dates" })).toBeVisible();
  } finally {
    await sql`delete from tuition_rate where academic_year_id in ${sql(years)}`;
    await sql`delete from academic_year where id in ${sql(years)}`;
    await sql.end();
  }
});
