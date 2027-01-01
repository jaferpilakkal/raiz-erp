import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import { fillForm, sendForm, signIn, signOut, unlock } from "./helpers";

// Screen 5 (M4). Forms are submitted through the public form, so every run starts from fresh, fictional data.
const RUN = Date.now().toString(36);
const sql = postgres(process.env.DATABASE_URL!);
let nth = 0;
const nextName = (label: string) => `E2E ${RUN} Review ${label} ${++nth}`;
const dubaiToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });

test.describe.configure({ mode: "serial" });
let removeOmar: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  removeOmar = await placeOmar();
});
test.afterAll(async () => {
  await removeOmar?.();
  await sql.end();
});

/**
 * A place for the seed's Omar (RZ-2023-044) in 2027-2028, the form's year, and a login email for his family; the
 * returned function takes both away.
 */
async function placeOmar() {
  const [at] = await sql<
    { year: string; start: string; months: number[]; grade: string; program: string; rlc: string }[]
  >`
    select y.id as year, y.start_date::text as start, y.term_months as months, g.id as grade, g.program_id as program,
      g.institution_id as rlc
    from grade g join academic_year y on y.institution_id = g.institution_id and y.label = '2027-2028'
    join institution i on i.id = g.institution_id and i.name = 'Raiz Learning Centre'
    where g.name = 'GRADE-9'`;
  const [plan] = await sql<{ id: string }[]>`
    insert into fee_plan (institution_id, academic_year_id, grade_id, admission_type, frozen_at, months_from, term_months)
    values (${at!.rlc}, ${at!.year}, ${at!.grade}, 're_registration', now(), ${at!.start}, ${at!.months}) returning id`;
  const [e] = await sql<{ id: string }[]>`
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status)
    select id, ${at!.year}, ${at!.rlc}, ${at!.program}, ${at!.grade}, 're_registration', ${at!.start}, ${plan!.id},
      'approved' from student where admission_no = 'RZ-2023-044' returning id`;
  const omarsLogin = (email: string | null) => sql`
    update family set login_email = ${email} where id = (select family_id from student where admission_no = 'RZ-2023-044')`;
  await omarsLogin(`e2e-omar-${RUN}@example.com`.toLowerCase());
  return async () => {
    await omarsLogin(null);
    await sql`delete from enrolment where id = ${e!.id}`;
    await sql`delete from fee_plan where id = ${plan!.id}`;
  };
}

/** A parent submits a form (own rate-limit window); returns the student's name. */
async function parentSubmits(browser: Browser, institution: "Raiz Global" | "Raiz Learning Centre", label: string) {
  const name = nextName(label);
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `e2e-review-${RUN}-${nth}` } });
  const page = await ctx.newPage();
  await page.goto("/apply");
  await fillForm(page, name, institution);
  await sendForm(page);
  await expect(page.getByTestId("reference")).toBeVisible();
  await ctx.close();
  return name;
}

/** Opens a form from the submissions list (the Review / Open button); returns its URL. */
async function openFromList(page: Page, name: string) {
  await page.goto(`/submissions?status=all&q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return page.url();
}

const section = (page: Page, title: string) =>
  page.locator("section", { has: page.getByRole("heading", { name: title, exact: true }) });
const continueToFees = (page: Page) => page.getByRole("button", { name: "Confirm and continue" }).first().click();
/** The Fees tab once the form is confirmed (its button is gone); these tests carry on from Details. */
async function backToDetails(page: Page) {
  await expect(page.getByRole("button", { name: "Confirm and continue" })).toHaveCount(0);
  await page.getByRole("link", { name: "Details", exact: true }).click();
  await expect(page.getByTestId("officer-confirms")).toBeVisible();
}

test("the officer opens a form from the queue, confirms it, and a correction behind the switch is logged and relocks", async ({
  page,
  browser,
}) => {
  const name = await parentSubmits(browser, "Raiz Learning Centre", "Queue");
  await signIn(page, "officer.lc@raiz.test");

  // the dashboard shows the six that wait longest; the whole queue is the Submissions list
  await page.goto("/submissions?status=submitted");
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expect(page.getByTestId("review-status")).toHaveText("Submitted");

  // a form is part of Submissions, so the menu keeps it marked
  await expect(
    page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Submissions" }),
  ).toHaveAttribute("aria-current", "page");

  // Officer confirms is on the Fees tab, with approval (13e.3); Details leads there from the start (13 Dec 2026)
  await page.getByRole("link", { name: "Continue to fees" }).click();
  // Officer confirms: next free number and today's date (Asia/Dubai) are offered; Continue saves them
  const confirm = section(page, "Officer confirms");
  await expect(confirm.getByLabel("Admission number")).toHaveValue(/^RZ-2027-\d{3,}$/);
  await expect(confirm.getByLabel("Admission date")).toHaveValue(dubaiToday());
  const no = await confirm.getByLabel("Admission number").inputValue();
  // "Next free" fills the box (it saves nothing); re-registration hides it, as that keeps the existing number
  const nextFree = confirm.getByRole("button", { name: `Next free: ${no}` });
  await confirm.getByLabel("Admission number").fill("RZ-2027-999");
  await nextFree.click();
  await expect(confirm.getByLabel("Admission number")).toHaveValue(no);
  await expect(confirm.getByLabel("Admission number")).toBeFocused();
  await confirm.getByLabel("Re-registration").check();
  await expect(nextFree).toHaveCount(0);
  await expect(confirm).toContainText("Re-registration keeps the existing number.");
  await confirm.getByLabel("New admission").check();
  await expect(nextFree).toBeVisible();
  await continueToFees(page);
  await backToDetails(page);
  await expect(page.getByTestId("officer-confirms")).toContainText(no);
  await expect(page.getByTestId("officer-confirms")).toContainText("New admission"); // the type as saved
  await expect(page.getByTestId("officer-confirms")).toContainText("Unique");
  await expect(page.getByRole("button", { name: "Confirm and continue" })).toHaveCount(0);
  // the checks panel warns (no photo was uploaded) without stopping anything
  await expect(page.getByTestId("checks").getByRole("listitem").filter({ hasText: "Photo uploaded" })).toContainText(
    "No",
  );

  // a correction behind the lock switch
  const father = section(page, "Father");
  await expect(father.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await unlock(page, father);
  await expect(father.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await father.getByLabel("Profession").fill("Engineer");
  await father.getByRole("button", { name: "Save" }).click();
  await expect(father.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(father).toContainText("Engineer");
  await expect(father.getByRole("textbox")).toHaveCount(0);

  // the activity log has it, with old and new value and who
  await page.getByRole("link", { name: "Activity" }).click();
  const entry = page.getByTestId("activity").getByRole("listitem").filter({ hasText: "Unlocked and changed" });
  // each change: its label, then From and To (`li li`: the change rows inside an entry)
  const change = (label: string) =>
    page
      .getByTestId("activity")
      .locator("li li")
      .filter({ has: page.getByText(label, { exact: true }) });
  await expect(entry.locator("li").filter({ hasText: "Father's profession" }).locator("dd")).toHaveText([
    "–",
    "Engineer",
  ]);
  await expect(entry).toContainText("Demo Officer (Learning Centre)");
  await expect(change("Admission number").locator("dd")).toHaveText(["–", no]);
  await expect(page.getByTestId("activity")).toContainText("Submitted by the parent");
  await signOut(page);
});

test("the lock switch asks once and records who unlocked: a Cancel relocks and the Activity log keeps the unlock", async ({
  page,
  browser,
}) => {
  const name = await parentSubmits(browser, "Raiz Learning Centre", "Unlock");
  await signIn(page, "officer.lc@raiz.test");
  const url = await openFromList(page, name);
  const father = section(page, "Father");

  // an unlock that cannot be recorded is not granted: the section stays locked and says why
  await page.route(url, (r) => (r.request().method() === "POST" ? r.abort() : r.fallback()));
  await unlock(page, father);
  await expect(father.getByRole("alert")).toContainText("Not unlocked: the unlock could not be recorded.");
  await expect(father.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(father.getByRole("textbox")).toHaveCount(0);
  await page.unroute(url);

  // the switch has a tooltip on keyboard focus, announced through aria-describedby (the name stays "Unlock Father")
  const toggle = father.getByRole("switch");
  // after the refused unlock, focus settles late (the dialog hands it back to the switch, the alert takes it), and a
  // late move closes the tooltip; leave the switch and focus it again until the focus holds (red on main twice)
  await expect(async () => {
    await toggle.blur();
    await toggle.focus();
    await expect(page.getByRole("tooltip")).toHaveText("Unlock to change", { timeout: 1000 });
  }).toPass({ timeout: 10000 });
  const describedBy = await toggle.getAttribute("aria-describedby");
  expect(describedBy).toBeTruthy();
  await expect(page.locator(`[id="${describedBy}"]`)).toHaveText("Unlock to change");

  // asks every time, in the agreed words; the way out keeps it locked and records nothing
  await toggle.click();
  const asking = page.getByRole("alertdialog");
  await expect(asking).toContainText("Unlock this section?");
  await expect(asking).toContainText("Changes are recorded with your name.");
  await asking.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(asking).toBeHidden();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(toggle).toBeFocused(); // focus comes back to the switch
  await expect(father.getByRole("textbox")).toHaveCount(0);

  // opens once the server has recorded it; Cancel relocks
  await toggle.click();
  await expect(asking).toContainText("Unlock this section?");
  await expect(asking).toContainText("Changes are recorded with your name.");
  await asking.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(father.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect(father.getByLabel("Name")).toBeFocused();
  await father.getByRole("button", { name: "Cancel" }).click();
  await expect(father.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(father.getByRole("textbox")).toHaveCount(0);

  // the unlock is on record with who, though nothing was saved; the one that was refused is not
  await page.getByRole("link", { name: "Activity" }).click();
  const entry = page.getByTestId("activity").getByRole("listitem").filter({ hasText: "Father unlocked" });
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText("Demo Officer (Learning Centre)");
  await expect(page.getByRole("link", { name: "Show full activity" })).toHaveCount(0); // five or fewer: all of it

  // Activity shows the latest five, then "Show full activity" loads the rest (the owner, 8 Dec 2026)
  await page.getByRole("link", { name: "Details", exact: true }).click();
  for (let i = 0; i < 5; i++) {
    await unlock(page, father);
    await expect(father.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    await father.getByRole("button", { name: "Cancel" }).click();
    await expect(father.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  }
  await page.getByRole("link", { name: "Activity" }).click();
  const entries = page.locator('[data-testid="activity"] > li');
  await expect(entries).toHaveCount(5);
  await expect(entries).toContainText(Array(5).fill("Father unlocked")); // the latest five, the oldest behind the link
  await expect(page.getByTestId("activity")).not.toContainText("Submitted by the parent");
  await page.getByRole("link", { name: "Show full activity" }).click();
  await expect(page).toHaveURL(/activity=all$/);
  await expect(page.getByTestId("activity")).toContainText("Submitted by the parent");
  expect(await entries.count()).toBeGreaterThan(5);
  await expect(page.getByRole("link", { name: "Show full activity" })).toHaveCount(0);
  await signOut(page);
});

test("a Save whose request fails says so, keeps what was typed and the section open, and the next Save goes through", async ({
  page,
  browser,
}) => {
  const name = await parentSubmits(browser, "Raiz Learning Centre", "SaveFails");
  await signIn(page, "officer.lc@raiz.test");
  const url = await openFromList(page, name);

  const father = section(page, "Father");
  await unlock(page, father);
  await father.getByLabel("Profession").fill("Pilot");
  // the save never reaches the server (connection lost): the server action's promise rejects
  await page.route(url, (r) => (r.request().method() === "POST" ? r.abort() : r.fallback()));
  await father.getByRole("button", { name: "Save" }).click();
  await expect(father.getByRole("alert")).toHaveText("Not saved. Try again; if this repeats, reload the page.");
  await expect(father.getByRole("button", { name: "Save" })).toBeEnabled();
  await expect(father.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect(father.getByLabel("Profession")).toHaveValue("Pilot");

  // connection back: the same Save goes through and the section relocks with the value
  await page.unroute(url);
  await father.getByRole("button", { name: "Save" }).click();
  await expect(father.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(father).toContainText("Pilot");
  await signOut(page);
});

test("a duplicate admission number is the one hard stop; a refused save keeps the section unlocked", async ({
  page,
  browser,
}) => {
  const first = await parentSubmits(browser, "Raiz Learning Centre", "First");
  const second = await parentSubmits(browser, "Raiz Learning Centre", "Second");
  await signIn(page, "officer.lc@raiz.test");

  await openFromList(page, first);
  await page.getByRole("link", { name: "Fees", exact: true }).click();
  const taken = await section(page, "Officer confirms").getByLabel("Admission number").inputValue();
  await continueToFees(page);
  await backToDetails(page);
  await expect(page.getByTestId("officer-confirms")).toContainText(taken);

  await openFromList(page, second);
  await page.getByRole("link", { name: "Fees", exact: true }).click();
  const number = section(page, "Officer confirms").getByLabel("Admission number");
  await number.fill(taken);
  await continueToFees(page);
  await expect(page.getByTestId("confirm-error")).toContainText("already on another open form");
  await expect(page.getByTestId("confirm-error")).toContainText("Next free now");
  await expect(page.getByTestId("confirm-error")).toBeFocused();
  await expect(number).toHaveAttribute("aria-invalid", "true");

  await number.fill("rz-2023-044"); // a seeded pupil's number, typed in lower case
  await continueToFees(page);
  await expect(page.getByTestId("confirm-error")).toContainText("RZ-2023-044 already belongs to a student");

  const fresh = (await page.getByTestId("confirm-error").textContent())!.match(/Next free now: (RZ-\d{4}-\d+)/)![1];
  await number.fill(fresh);
  await continueToFees(page);
  await backToDetails(page);
  await expect(page.getByTestId("officer-confirms")).toContainText(fresh);

  // a save the server refuses: the section stays unlocked, the field is marked, the message has focus
  const mother = section(page, "Mother");
  await unlock(page, mother);
  await mother.getByLabel("Mobile").fill("050 000");
  await mother.getByRole("button", { name: "Save" }).click();
  await expect(mother.getByRole("alert")).toContainText("UAE mobile");
  await expect(mother.getByRole("alert")).toBeFocused();
  await expect(mother.getByLabel("Mobile")).toHaveAttribute("aria-invalid", "true");
  await expect(mother.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await mother.getByRole("button", { name: "Cancel" }).click();
  await expect(mother.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await signOut(page);
});

test("request info, info received, then reject; a decided form shows no switches", async ({ page, browser }) => {
  const name = await parentSubmits(browser, "Raiz Learning Centre", "Status");
  await signIn(page, "officer.lc@raiz.test");
  await openFromList(page, name);

  const ask = page.getByTestId("reason-note");
  await ask.getByRole("button", { name: "Request info", expanded: false }).click(); // opens the note
  await ask.getByLabel("What is missing?").fill("A copy of the Emirates ID");
  await ask.locator("form").getByRole("button", { name: "Request info" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Needs info");
  await expect(page.getByText("Info requested: A copy of the Emirates ID")).toBeVisible();

  await page.getByRole("button", { name: "Info received" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Submitted");

  const reject = page.getByTestId("reason-reason");
  await reject.getByRole("button", { name: "Reject", expanded: false }).click();
  await expect(reject.getByLabel("Reason")).toBeVisible();
  await page.keyboard.press("Escape"); // Escape folds the note and returns focus to its button
  await expect(reject.getByLabel("Reason")).toBeHidden();
  await expect(reject.getByRole("button", { name: "Reject", expanded: false })).toBeFocused();
  await reject.getByRole("button", { name: "Reject", expanded: false }).click();
  await reject.getByLabel("Reason").fill("Applied twice");
  await reject.locator("form").getByRole("button", { name: "Reject" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Rejected");
  await expect(page.getByText("Rejected: Applied twice")).toBeVisible();
  await expect(page.getByRole("switch")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Request info|Reject)$/ })).toHaveCount(0); // no Request info / Reject
  await expect(page.getByRole("button", { name: /Continue|Info received/ })).toHaveCount(0);
  await signOut(page);
});

test("a Raiz Global officer finds a Raiz Learning Centre sibling; other staff cannot open the form at all", async ({
  page,
  browser,
}) => {
  const name = await parentSubmits(browser, "Raiz Global", "Sibling");
  await signIn(page, "officer@raiz.test"); // Raiz Global only
  const url = await openFromList(page, name);

  await page.getByLabel("Search all institutions").fill("Omar");
  const hit = page.getByTestId("sibling-hits").locator("label", { hasText: "RZ-2023-044" });
  await expect(hit).toContainText("Omar Rahman");
  // MetaList draws the separators, so each fact is matched on its own
  await expect(hit).toContainText("Grade 9");
  await expect(hit).toContainText("Raiz Learning Centre");
  await expect(hit).toContainText("Active");
  await hit.getByRole("radio").check();
  await page.getByRole("button", { name: "Verified: apply 10%" }).click();
  await expect(page.getByTestId("sibling-verdict")).toHaveText("Verified: Omar Rahman (RZ-2023-044)");
  // the owner, 30 Dec 2026: Omar's family signs in with another email, so the officer asks the parent; no address shown
  const otherEmail = page.getByText("This form's email is not the one the sibling's family signs in with.");
  await expect(otherEmail).toBeVisible();
  await expect(page.getByText(/e2e-omar-/i)).toHaveCount(0);
  // 13c.3: the form claims no elder sibling but one is verified: a warning, not a block
  await expect(page.getByTestId("sibling-mismatch")).toHaveText(
    "The parent's form says otherwise: check before approving",
  );
  // 13d.1: one verdict badge, the mismatch a quiet line under it (not a second coloured box)
  await expect(page.getByTestId("sibling-verdict")).toHaveCount(1);
  const verdictBox = await page.getByTestId("sibling-verdict").boundingBox();
  const lineBox = await page.getByTestId("sibling-mismatch").boundingBox();
  expect(lineBox!.y).toBeGreaterThan(verdictBox!.y + verdictBox!.height - 1);
  // the header's status badge reads the same on Details and Fees
  const statusOn = async (path: string) => {
    await page.goto(`${url}${path}`);
    return page.getByTestId("review-status").innerText();
  };
  const onDetails = await statusOn("");
  expect(await statusOn("/fees")).toBe(onDetails);
  await page.goto(url);
  // a recorded verdict hides the search and the buttons until "Check again"
  await expect(page.getByRole("button", { name: "Verified: apply 10%" })).toBeHidden();
  await expect(page.getByLabel("Search all institutions")).toBeHidden();
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByRole("button", { name: "Verified: apply 10%" })).toBeVisible();
  await expect(page.getByTestId("checks").getByRole("listitem").filter({ hasText: "Sibling claim" })).toContainText(
    "Verified",
  );
  // screen 6's header: the "admission no · institution · grade" pill (no number until confirmed) and the tag
  await page.goto(`${url}/fees`);
  await expect(otherEmail).toBeVisible();
  // MetaList draws the separators; still no admission number before it is confirmed
  await expect(page.getByTestId("review-pill")).toHaveText(/^Raiz Global·KG 1·(New admission|Re-registration)$/);
  await expect(page.getByTestId("review-top")).toContainText("Sibling verified");
  await signOut(page);

  // out of scope or not an officer: the same 404 as an unknown id
  for (const email of ["officer.lc@raiz.test", "coordinator@raiz.test"]) {
    await signIn(page, email);
    expect((await page.goto(url))?.status(), email).toBe(404);
    expect((await page.goto(`${url}/activity`))?.status(), `${email} activity`).toBe(404);
    expect((await page.goto(`${url}/fees`))?.status(), `${email} fees`).toBe(404);
    await signOut(page);
  }
  await signIn(page, "officer.lc@raiz.test");
  expect((await page.goto("/applications/not-a-uuid"))?.status()).toBe(404);
  expect((await page.goto(`/applications/${crypto.randomUUID()}/activity`))?.status()).toBe(404);
  await signOut(page);
});
