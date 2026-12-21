import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { confirmFromList, RUN, signIn, signOut, submitForm, unlock } from "./helpers";

// Screen 8 (M7): the coordinator creates a division and enrols a cohort in one action.
test.describe.configure({ mode: "serial" });

const RLC = "22222222-2222-4222-8222-222222222222";
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const kpi = async (page: Page, id: string) => Number(await page.getByTestId(id).locator("[data-value]").textContent());

test("a coordinator creates a division, allocates two of three; the roll and the dashboard show them", async ({
  page,
  browser,
}) => {
  const names = [
    await submitForm(browser, "Divisions", "A"),
    await submitForm(browser, "Divisions", "B"),
    await submitForm(browser, "Divisions", "C"),
  ];
  const teacher = `E2E ${RUN} Teacher`;
  const division = `Division${RUN}`; // one long word: it must scroll inside its table, not widen the page at 375 px

  // a class teacher holds the Teacher role at the institution (stage 2, decision 15): a person with a login
  const sql = postgres(process.env.DATABASE_URL!);
  try {
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`; // HR's start is not part of this test
      const [{ id: userId }] = await tx`insert into auth.users (id, email, aud, role)
        values (gen_random_uuid(), ${`teacher-${RUN}@example.test`}, 'authenticated', 'authenticated') returning id`;
      await tx`insert into user_profile (user_id, full_name) values (${userId}, ${teacher})`;
      const [{ id }] =
        await tx`insert into staff_member (full_name, user_id) values (${teacher}, ${userId}) returning id`;
      await tx`insert into staff_employment (staff_id, institution_id) values (${id}, ${RLC})`;
      await tx`insert into staff_access (user_id, institution_id, role) values (${userId}, ${RLC}, 'teacher')`;
    });
  } finally {
    await sql.end();
  }

  // the officer approves the three; divisions are not theirs
  await signIn(page, "officer.lc@raiz.test");
  for (const name of names) {
    await confirmFromList(page, name);
    await page.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByTestId("review-status")).toHaveText("Approved");
  }
  expect((await page.goto("/divisions"))?.status()).toBe(404);
  await signOut(page);

  await signIn(page, "coordinator@raiz.test");
  const approvedBefore = await kpi(page, "kpi-approved"); // Academics' dashboard: who waits for a division
  await page.getByRole("link", { name: "Divisions", exact: true }).click();
  await page.getByLabel("Grade", { exact: true }).selectOption({ label: "Grade 3" });
  await page.waitForURL(/grade=/); // a picker reloads the page on change
  await expect(page.getByTestId("divisions")).toContainText("Grade 3 divisions");

  const form = page.getByTestId("new-division");
  await form.getByRole("button", { name: "New division", expanded: false }).click();
  await form.getByLabel("Division").fill(division);
  await form.getByLabel("Capacity").fill("25");
  await form.getByLabel("Class teacher").selectOption({ label: teacher });
  await form.getByRole("button", { name: "Create division" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Division ${division} created.` })).toBeVisible(); // the toast
  // on a phone the record sits under the list: opening a division scrolls to it (the owner, 3 Dec 2026)
  await page.setViewportSize({ width: 375, height: 800 });
  await page.getByRole("link", { name: division, exact: true }).click();
  await expect(page).toHaveURL(/#division$/);
  await expect(page.getByTestId("division-record")).toContainText(`Division ${division}`);
  await expect(page.getByTestId("division-record")).toBeInViewport();
  await page.setViewportSize({ width: 1280, height: 800 });

  const queue = page.getByTestId("queue");
  for (const name of names) await expect(queue).toContainText(name);
  await page.getByLabel(`Select ${names[0]}`).check();
  await page.getByLabel(`Select ${names[1]}`).check();
  await queue.locator('select[name="divisionId"]').selectOption({ label: division });
  await queue.getByRole("button", { name: "Allocate" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Allocated 2 to ${division}.` })).toBeVisible(); // the toast
  await expect(queue).not.toContainText(names[0]);
  await expect(queue).toContainText(names[2]); // the third stays Approved, waiting

  const record = page.getByTestId("division-record");
  await expect(record).toContainText(teacher);
  await expect(record.getByTestId("capacity")).toHaveText("2 of 25 allocated");
  const roll = page.getByTestId("roll");
  await expect(roll).toContainText(names[0]);
  await expect(roll).toContainText(names[1]);
  await expect(roll).not.toContainText(names[2]);

  // the division record sits behind the switch and relocks on save
  await unlock(page, record);
  await record.getByLabel("Capacity").fill("30");
  await record.getByRole("button", { name: "Save" }).click();
  await expect(record.getByTestId("capacity")).toHaveText("2 of 30 allocated");
  await expect(record.getByRole("switch")).toHaveAttribute("aria-checked", "false");

  await page.getByRole("button", { name: "Print class list" }).click();
  await expect(page.locator("iframe#print-frame")).toHaveAttribute("src", /^\/print\/divisions\/[0-9a-f-]+$/);
  const printed = page.frameLocator("iframe#print-frame").getByTestId("class-list");
  await expect(printed).toContainText(division);
  await expect(printed).toContainText(names[0]);
  // each student's parents and their mobiles (the owner, 8 Dec 2026)
  await expect(printed.getByRole("columnheader")).toHaveText([
    "Roll",
    "Adm. no.",
    "Student",
    "Father",
    "Father’s mobile",
    "Mother",
    "Mother’s mobile",
  ]);
  await expect(printed.getByRole("row").filter({ hasText: names[0] })).toContainText("Fictional Father");

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });

  // Remove division (the owner, 8 Dec 2026): asked once, refused while a student is in it
  const remove = page.getByTestId("remove-division");
  const ask = page.getByRole("alertdialog");
  await remove.getByRole("button", { name: "Remove division" }).click();
  await expect(ask).toContainText(`Remove division ${division}?`);
  await ask.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(remove.getByRole("alert")).toContainText(`Division ${division} has students, enrolled or withdrawn.`);
  // an empty one is removed and leaves the list
  const spare = `Spare${RUN}`;
  const opener = form.getByRole("button", { name: "New division" }); // the panel may still be open from the first
  if ((await opener.getAttribute("aria-expanded")) !== "true") await opener.click();
  await form.getByLabel("Division").fill(spare);
  await form.getByLabel("Capacity").fill("10");
  await form.getByRole("button", { name: "Create division" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Division ${spare} created.` })).toBeVisible();
  await page.getByRole("link", { name: spare, exact: true }).click();
  await expect(page.getByTestId("division-record")).toContainText(`Division ${spare}`);
  await remove.getByRole("button", { name: "Remove division" }).click();
  await expect(ask).toContainText(`Remove division ${spare}?`);
  await ask.getByRole("button", { name: "Keep" }).click(); // the way out removes nothing
  await expect(page.getByTestId("divisions")).toContainText(spare);
  await remove.getByRole("button", { name: "Remove division" }).click();
  await ask.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: `Division ${spare} removed.` })).toBeVisible();
  await expect(page.getByTestId("divisions")).not.toContainText(spare);
  await expect(page.getByTestId("divisions")).toContainText(division);
  // a division is removed, not deleted: its name is free again for a new one
  if ((await opener.getAttribute("aria-expanded")) !== "true") await opener.click();
  await form.getByLabel("Division").fill(spare);
  await form.getByLabel("Capacity").fill("10");
  await form.getByRole("button", { name: "Create division" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Division ${spare} created.` })).toBeVisible();
  await expect(page.getByTestId("divisions")).toContainText(spare);

  // All grades (owner, 7 Dec 2026): every division with its grade; no queue and no new division until one grade
  await page.getByLabel("Grade", { exact: true }).selectOption({ label: "All grades" });
  await page.waitForURL(/grade=all/);
  const all = page.getByTestId("divisions");
  await expect(all).toContainText("All divisions");
  await expect(all.getByRole("columnheader", { name: "Grade" })).toBeVisible();
  await expect(all.getByRole("row").filter({ hasText: division })).toContainText("Grade 3");
  await expect(page.getByTestId("queue")).toHaveCount(0);
  await expect(page.getByTestId("new-division")).toHaveCount(0);
  await all.getByRole("link", { name: division, exact: true }).click();
  await expect(page.getByTestId("division-record")).toContainText(`Grade 3 · Division ${division}`);
  await expect(page.getByTestId("roll")).toContainText(names[0]);

  await page.goto("/dashboard/academics");
  expect(await kpi(page, "kpi-approved")).toBe(approvedBefore - 2);
  await expect(page.getByTestId("kpi-enrolled")).toHaveCount(0); // Admission's figure; the count itself: divisions.test.ts
});
