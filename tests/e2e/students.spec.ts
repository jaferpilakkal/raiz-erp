import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { formatDate } from "../../lib/format";
import { confirmFromList, fillForm, RUN, sendForm, signIn, signOut, submitForm, unlock } from "./helpers";

// Screen 12 (M9a): the students list, Change status, and the student record behind the switch with its photo.
test.describe.configure({ mode: "serial" });

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
/** T12's parts on the opened record; Health has its switch for whoever keeps it, the other four have none. */
async function officeParts(page: Page) {
  const opened = page.getByTestId("opened");
  for (const name of ["Health", "Transport", /^Absences, /, "Remarks and appreciations", "Report cards"])
    await expect(opened.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(opened.getByRole("switch", { name: /^Unlock (Transport|Absences|Remarks|Report cards)/ })).toHaveCount(
    0,
  );
}
const row = (page: Page, name: string) => page.getByTestId("students").getByRole("row", { name: new RegExp(name) });

async function approve(page: Page, name: string) {
  await confirmFromList(page, name);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  return page.url().match(/applications\/([0-9a-f-]+)\//)![1];
}

test("an officer withdraws an approved student: reason required, both statuses follow, the letter stays as it was", async ({
  page,
  browser,
  request,
}) => {
  const name = await submitForm(browser, "Students", "W");
  await signIn(page, "officer.lc@raiz.test");
  const formId = await approve(page, name);

  await page.getByRole("link", { name: "Students", exact: true }).click(); // not "Fee accounts"
  // the list opens on Enrolled; a search lists as it is typed, whatever the status (the owner, 9 and 12 Dec 2026)
  await expect(page.getByRole("combobox", { name: "Status", exact: true })).toHaveValue("enrolled");
  await page.getByLabel("Search").fill(name);
  await expect(row(page, name)).toContainText("Approved");
  await expect(row(page, name)).toContainText("Active");
  await page.getByRole("link", { name: name, exact: true }).click();

  // Health is a part of its own behind its own switch (T12); "Medical information" stays on the form's page only
  const health = page.locator("section[data-unlocked]", {
    has: page.getByRole("heading", { name: "Health", exact: true }),
  });
  await expect(page.getByRole("heading", { name: "Previous school and residence", exact: true })).toBeVisible();
  await expect(page.getByTestId("opened")).not.toContainText("Medical information");
  await unlock(page, health);
  await health.getByLabel("Allergies").fill("Peanuts");
  await health.getByRole("button", { name: "Save" }).click();
  await expect(health.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(health).toContainText("Peanuts");

  const box = page.getByTestId("change-status");
  await expect(box).toContainText("Approved");
  await expect(page.getByRole("button", { name: "Print ID card" })).toHaveCount(0); // no division, no cards (Q21 A)
  await expect(box.getByLabel("New status").locator("option")).toHaveText(["Withdrawn"]);
  const date = box.getByLabel("Effective date");
  const today = await date.inputValue();
  await date.fill("2026-11-05"); // a date other than the default, then a refused submit
  await box.getByRole("button", { name: "Update status" }).click();
  await expect(box.getByRole("alert")).toHaveText("Write the reason for the withdrawal");
  await expect(box.getByRole("alert")).toBeFocused(); // a refusal takes focus
  // the refusal resets the form: the date sent is the default again, and the box shows that date, not the one picked
  await expect(date).toHaveValue(today);
  await expect(box.locator("[data-slot=date-field]")).toHaveText(formatDate(today));
  await box.getByLabel("Reason").fill("Family moved abroad");
  await box.getByRole("button", { name: "Update status" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Status updated." })).toBeVisible(); // read from the toast
  await expect(row(page, name)).toContainText("Withdrawn");
  await expect(row(page, name).getByText("Withdrawn")).toHaveCount(2); // enrolment and student
  await expect(health).toContainText("Peanuts"); // read only once the child has left
  await expect(health.getByRole("switch")).toHaveCount(0);
  await officeParts(page); // all five stay for a child who has left

  // back in the same year (C3): the day of return is asked; then Approved again, waiting for a division
  await expect(box.getByLabel("New status").locator("option")).toHaveText(["Approved"]);
  await expect(box.getByLabel("Day of return")).toHaveValue(today);
  await box.getByRole("button", { name: "Update status" }).click();
  await expect(box.getByLabel("New status").locator("option")).toHaveText(["Withdrawn"]);
  await expect(row(page, name)).toContainText("Approved");
  await expect(row(page, name)).toContainText("Active");

  await page.goto(`/applications/${formId}/letter`); // the Health re-issued it; the withdrawal and a return for the whole year did not
  await expect(page.getByTestId("letter-version")).toHaveText("v2");
  await expect(page.getByTestId("letter-versions").locator("tbody").getByRole("row")).toHaveCount(2); // both are kept

  const csv = await page.request.get(`/api/students/export?status=all&q=${encodeURIComponent(name)}`);
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain(`${name},Raiz Learning Centre,GRADE-3 · none,New,`);
  expect((await request.get("/api/students/export")).status()).toBe(401); // no session
  await signOut(page);
});

test("a child withdrawn during the year has a leaving certificate to print", async ({ page, browser }) => {
  const name = await submitForm(browser, "Students", "L");
  await signIn(page, "officer.lc@raiz.test");
  await approve(page, name);
  await page.goto(`/students?q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("button", { name: "Print leaving certificate" })).toHaveCount(0);
  const box = page.getByTestId("change-status");
  // after the year's first day: a place given up before it begins has none
  await box.getByLabel("Effective date").fill("2027-05-05");
  await box.getByLabel("Reason").fill("Moving to another city");
  await box.getByRole("button", { name: "Update status" }).click();
  await expect(page.getByRole("button", { name: "Print leaving certificate" })).toBeVisible();
});

test("a coordinator opens a student from the roll, renames them and adds a photo; the cards follow", async ({
  page,
  browser,
}) => {
  const first = await submitForm(browser, "Students", "A"); // first on the roll, no photo
  const second = await submitForm(browser, "Students", "B", true);
  const division = `Students${RUN}`;

  await signIn(page, "officer.lc@raiz.test");
  for (const n of [first, second]) await approve(page, n);
  await page.goto(`/students?status=all&q=${encodeURIComponent(first)}`);
  const feeColumn = page.getByTestId("students").getByRole("columnheader", { name: /^Fee/ });
  await expect(feeColumn).toHaveCount(1);
  const fee = (await row(page, first).innerText()).match(/\d{1,2},\d{3}/)![0]; // the year's total, as an officer reads it
  await signOut(page);

  await signIn(page, "coordinator@raiz.test");
  // a coordinator is sent no fee: not in the page, its source or its file (design §9.1)
  const found = `status=all&q=${encodeURIComponent(first)}`;
  await page.goto(`/students?${found}`);
  await expect(row(page, first)).toContainText("Approved");
  await expect(feeColumn).toHaveCount(0);
  const feeless = async (url: string) => {
    const text = await (await page.request.get(url)).text();
    expect(text).toContain(first);
    for (const figure of [fee, fee.replace(",", ""), "fee-tag"]) expect(text).not.toContain(figure);
    return text;
  };
  await feeless(page.url());
  expect((await feeless(`/api/students/export?${found}`)).split("\r\n")[0]).not.toContain("Fee");
  await page.goto("/divisions");
  await page.getByLabel("Grade", { exact: true }).selectOption({ label: "Grade 3" });
  await page.waitForURL(/grade=/); // a picker reloads the page on change
  const form = page.getByTestId("new-division");
  await form.getByRole("button", { name: "New division", expanded: false }).click();
  await form.getByLabel("Division").fill(division);
  await form.getByLabel("Capacity").fill("25");
  await form.getByRole("button", { name: "Create division" }).click();
  await page.getByRole("link", { name: division, exact: true }).click();
  const queue = page.getByTestId("queue");
  for (const n of [first, second]) await page.getByLabel(`Select ${n}`).check();
  await queue.locator('select[name="divisionId"]').selectOption({ label: division });
  await queue.getByRole("button", { name: "Allocate" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Allocated 2 to ${division}.` })).toBeVisible(); // the toast
  const divisionUrl = page.url();

  await page.getByTestId("roll").getByRole("link", { name: first }).click();
  await expect(page.getByTestId("record-title")).toContainText(first);
  await expect(page.getByTestId("record-title")).toContainText(`Grade 3 ${division}`);
  const openRow = page.getByTestId("students").locator('tr[aria-current="true"]'); // the open student, marked in the list
  await expect(openRow).toHaveCount(1);
  await expect(openRow).toContainText(first);
  await expect(page.getByTestId("change-status")).toHaveCount(0); // officers change status
  await officeParts(page); // Health is read here, not changed
  await expect(page.getByRole("switch", { name: "Unlock Health" })).toHaveCount(0);
  await expect(page.getByTestId("opened")).toContainText("Photo missing");
  await expect(feeColumn).toHaveCount(0);
  await feeless(page.url()); // nor in the opened record

  const renamed = `${first} Renamed`;
  const lock = (title: string) =>
    page.locator("section[data-unlocked]", { has: page.getByRole("heading", { name: title, exact: true }) });
  const student = lock("Student");
  await unlock(page, student);
  await student.getByLabel("Name").fill(renamed);
  await student.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("record-title")).toContainText(renamed);
  await expect(student.getByRole("switch")).toHaveAttribute("aria-checked", "false"); // relocked

  const photo = lock("Photo");
  await unlock(page, photo);
  const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#654" } })
    .png()
    .toBuffer();
  await photo.locator('input[type="file"]').setInputFiles({ name: "child.png", mimeType: "image/png", buffer: png });
  await photo.getByRole("button", { name: "Save" }).click();
  await expect(photo.getByRole("img", { name: `Photo of ${renamed}` })).toBeVisible();

  // the student's documents behind the switch (owner, 7 Dec 2026): a photo of a passport becomes its PDF
  const docs = lock("Documents");
  await expect(docs.getByRole("link", { name: "Open PDF" })).toHaveCount(0);
  await unlock(page, docs);
  await docs.locator("#doc-passport").setInputFiles({ name: "passport.png", mimeType: "image/png", buffer: png });
  await expect(docs.getByRole("button", { name: "Remove passport.png from Passport" })).toBeVisible();
  await docs.getByRole("button", { name: "Save" }).click();
  await expect(docs.getByRole("link", { name: "Open PDF" })).toHaveCount(1);

  // opening another student mid-unlock drops the unsaved form and relocks every section (Codex, PR #13 round 1)
  await unlock(page, student);
  await student.getByLabel("Name").fill("Typed for the wrong child");
  await page.getByRole("link", { name: second, exact: true }).click();
  await expect(page.getByTestId("record-title")).toContainText(second);
  await expect(openRow).toHaveCount(1);
  await expect(openRow).toContainText(second);
  await expect(student.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(student.getByLabel("Name")).toHaveCount(0);

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  // a phone shows the opened record alone, with the way back to the list; the list is entries, none of them cut (ADR-062)
  const list = page.getByRole("table", { name: "Students" });
  const record = page.getByTestId("opened");
  await expect(record).toBeVisible();
  await expect(list).toBeHidden();
  await record.getByRole("link", { name: "Students", exact: true }).click();
  await expect(record).toHaveCount(0);
  await expect(list).toBeVisible();
  expect(await list.locator("..").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(list).not.toHaveAttribute("data-more", "true");

  await page.goto(divisionUrl);
  await expect(page.getByTestId("roll")).not.toContainText("Photo missing");
  await page.getByRole("link", { name: "View cards" }).click();
  await expect(page.getByTestId("id-card")).toContainText(renamed);
  await expect(page.getByTestId("card-counts").getByRole("row", { name: /Photo missing/ })).toContainText("0");
  await signOut(page);

  // an enrolled student has two ways on: neither is chosen beforehand, nor again after a refusal (Codex, PR #233)
  await signIn(page, "officer.lc@raiz.test");
  await page.goto(`/students?q=${encodeURIComponent(second)}`);
  await page.getByRole("link", { name: second, exact: true }).click();
  const box = page.getByTestId("change-status");
  const status = box.getByLabel("New status");
  const update = box.getByRole("button", { name: "Update status" });
  await expect(status.locator("option")).toHaveText(["Choose…", "Completed", "Withdrawn"]);
  await expect(status).toHaveValue("");
  await update.click(); // the browser holds it back: a status must be chosen
  await expect(status).toBeFocused();
  await status.selectOption("withdrawn");
  await update.click();
  await expect(box.getByRole("alert")).toHaveText("Write the reason for the withdrawal");
  await expect(status).toHaveValue("");
  await page.reload();
  await expect(box).toContainText("Enrolled"); // neither click changed it

  // on a phone it is a sheet behind the button at the foot (ADR-064): closed it changes nothing, and used it goes away
  await page.setViewportSize({ width: 375, height: 812 });
  const open = page.getByRole("button", { name: "Change status", exact: true });
  await expect(box).toBeHidden();
  await open.click();
  await status.selectOption("withdrawn");
  await page.getByRole("button", { name: "Close change status" }).click();
  await expect(box).toBeHidden();
  await page.reload();
  await expect(box).toContainText("Enrolled");
  await open.click();
  await status.selectOption("withdrawn");
  await update.click();
  await expect(box.getByRole("alert")).toBeVisible(); // a refusal keeps the sheet
  await status.selectOption("withdrawn");
  await box.getByLabel("Reason").fill("Moving to another city");
  await update.click();
  await expect(page.getByRole("status").filter({ hasText: "Status updated." })).toBeVisible();
  await expect(box).toBeHidden();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(status.locator("option")).toHaveText(["Approved"]); // withdrawn: the one way on is back
  await signOut(page);

  // another centre's officer: the row is not listed and opening it by id shows nothing
  await signIn(page, "officer@raiz.test");
  await page.goto(`/students?status=all&q=${encodeURIComponent(renamed)}`);
  await expect(page.getByTestId("students")).toContainText("No students match these filters.");
});

test("carry-over: manual entry with the issued number and a backdated admission date; letter v1 prints that date", async ({
  page,
}) => {
  const name = `E2E ${RUN} Students Carried`;
  const issued = `CO-${RUN.toUpperCase()}`; // issued from the sheet before go-live, in a legacy format
  await signIn(page, "officer.lc@raiz.test");
  await page.goto("/submissions/new");
  await fillForm(page, name, "Raiz Learning Centre");
  await page.getByLabel("School year").selectOption({ label: "2027–2028" });
  await sendForm(page, "Confirm and save");
  await expect(page.getByRole("status")).toContainText("Form saved");

  await page.goto(`/submissions?status=all&q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name, exact: true }).click();
  await page.getByRole("link", { name: "Fees", exact: true }).click();
  await page.getByLabel("Admission number").fill(issued);
  await page.getByLabel("Admission date").fill("2026-09-15");
  await page.getByRole("button", { name: "Confirm and continue" }).first().click();
  await expect(page).toHaveURL(/\/fees$/);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");

  await page.getByRole("link", { name: "Letter", exact: true }).click();
  await expect(page.getByTestId("letter-version")).toHaveText("v1");
  await expect(page.getByTestId("letter")).toContainText(issued);
  await expect(page.getByTestId("letter")).toContainText("15-09-2026");
  await signOut(page);
});
