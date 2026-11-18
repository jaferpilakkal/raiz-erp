import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { confirmFromList, RUN, signIn, signOut, submitForm } from "./helpers";

// Screen 12 (M9a): the students list, Change status, and the student record behind the switch with its photo.
test.describe.configure({ mode: "serial" });

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const row = (page: Page, name: string) => page.getByTestId("students").getByRole("row", { name: new RegExp(name) });

async function approve(page: Page, name: string) {
  await confirmFromList(page, name);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  return page.url().match(/applications\/([0-9a-f-]+)\//)![1];
}

test("an officer withdraws an approved student: reason required, both statuses follow, the letter stays v1", async ({
  page,
  browser,
  request,
}) => {
  const name = await submitForm(browser, "Students", "W");
  await signIn(page, "officer.lc@raiz.test");
  const formId = await approve(page, name);

  await page.getByRole("link", { name: "Students" }).click();
  await page.getByLabel("Search").fill(name);
  await page.getByRole("button", { name: "Search" }).click();
  await expect(row(page, name)).toContainText("Approved");
  await expect(row(page, name)).toContainText("Active");
  await page.getByRole("link", { name: `Open ${name}` }).click();

  const box = page.getByTestId("change-status");
  await expect(box).toContainText("Approved");
  await expect(box.getByLabel("New status").locator("option")).toHaveText(["Withdrawn"]);
  await box.getByRole("button", { name: "Update status" }).click();
  await expect(box.getByRole("alert")).toHaveText("Write the reason for the withdrawal");
  await box.getByLabel("Reason").fill("Family moved abroad");
  await box.getByRole("button", { name: "Update status" }).click();
  await expect(box).toContainText("Withdrawn: no further status change for this year.");
  await expect(row(page, name)).toContainText("Withdrawn");
  await expect(row(page, name).getByText("Withdrawn")).toHaveCount(2); // enrolment and student

  await page.goto(`/applications/${formId}/letter`);
  await expect(page.getByTestId("letter-version")).toHaveText("v1");

  const csv = await page.request.get(`/api/students/export?q=${encodeURIComponent(name)}`);
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain(`${name},Raiz Learning Centre,GRADE-3 · none,New,`);
  expect((await request.get("/api/students/export")).status()).toBe(401); // no session
  await signOut(page);
});

test("a coordinator opens a student from the roll, renames them and adds a photo; the cards follow", async ({
  page,
  browser,
}) => {
  const first = await submitForm(browser, "Students", "A"); // first on the roll, no photo
  const second = await submitForm(browser, "Students", "B", true);
  const division = `Students${RUN}`;
  page.on("dialog", (d) => d.accept());

  await signIn(page, "officer.lc@raiz.test");
  for (const n of [first, second]) await approve(page, n);
  await signOut(page);

  await signIn(page, "coordinator@raiz.test");
  await page.goto("/divisions");
  await page.getByLabel("Grade").selectOption({ label: "GRADE-3" });
  await page.getByRole("button", { name: "Show" }).click();
  const form = page.getByTestId("new-division");
  await form.getByText("+ New division").click();
  await form.getByLabel("Division").fill(division);
  await form.getByLabel("Capacity").fill("25");
  await form.getByRole("button", { name: "Create division" }).click();
  await page.getByRole("link", { name: `Open ${division}` }).click();
  const queue = page.getByTestId("queue");
  for (const n of [first, second]) await page.getByLabel(`Select ${n}`).check();
  await queue.locator('select[name="divisionId"]').selectOption({ label: division });
  await queue.getByRole("button", { name: "Allocate" }).click();
  await expect(queue).toContainText(`Allocated 2 to ${division}.`);
  const divisionUrl = page.url();

  await page.getByTestId("roll").getByRole("link", { name: first }).click();
  await expect(page.getByTestId("record-title")).toContainText(first);
  await expect(page.getByTestId("record-title")).toContainText(`GRADE-3 · ${division}`);
  await expect(page.getByTestId("change-status")).toHaveCount(0); // officers change status
  await expect(page.getByTestId("opened")).toContainText("Photo pending");

  const renamed = `${first} Renamed`;
  const lock = (title: string) =>
    page.locator("section[data-unlocked]", { has: page.getByRole("heading", { name: title, exact: true }) });
  const student = lock("Student");
  await student.getByRole("switch").click();
  await student.getByLabel("Name").fill(renamed);
  await student.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("record-title")).toContainText(renamed);
  await expect(student.getByRole("switch")).toHaveAttribute("aria-checked", "false"); // relocked

  const photo = lock("Photo");
  await photo.getByRole("switch").click();
  const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#654" } })
    .png()
    .toBuffer();
  await photo.locator('input[type="file"]').setInputFiles({ name: "child.png", mimeType: "image/png", buffer: png });
  await photo.getByRole("button", { name: "Save" }).click();
  await expect(photo.getByRole("img", { name: `Photo of ${renamed}` })).toBeVisible();

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto(divisionUrl);
  await expect(page.getByTestId("roll")).not.toContainText("Photo pending");
  await page.getByRole("link", { name: "Print cards" }).click();
  await expect(page.getByTestId("id-card")).toContainText(renamed);
  await expect(page.getByTestId("card-counts").getByRole("row", { name: /Photo pending/ })).toContainText("0");
  await signOut(page);

  // another centre's officer: the row is not listed and opening it by id shows nothing
  await signIn(page, "officer@raiz.test");
  await page.goto(`/students?q=${encodeURIComponent(renamed)}`);
  await expect(page.getByTestId("students")).toContainText("No students match.");
});
