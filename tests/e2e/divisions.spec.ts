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

  // a student opened from the roll leads back to this division, on a phone and on a desktop (the owner, 2 Jan 2027)
  const divisionUrl = new URL(page.url());
  const here = divisionUrl.searchParams;
  const opened = page.getByTestId("opened");
  const backToDivision = opened.getByRole("link", { name: "Divisions" });
  const atDivision = async () => {
    await expect(record).toContainText(`Division ${division}`);
    expect(new URL(page.url()).searchParams.get("division")).toBe(here.get("division"));
    expect(new URL(page.url()).searchParams.get("grade")).toBe(here.get("grade"));
  };
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await roll.getByRole("link", { name: names[0]! }).click();
    await expect(opened).toContainText(names[0]!);
    await page.reload();
    await backToDivision.click();
    await atDivision();
    await roll.getByRole("link", { name: names[0]! }).click();
    await expect(opened).toContainText(names[0]!);
    await page.goBack(); // the browser's own Back
    await atDivision();
  }
  // still there after the switch is opened and a section is saved
  await roll.getByRole("link", { name: names[0]! }).click();
  await unlock(page, "Student");
  await opened.getByRole("button", { name: "Save" }).click();
  await expect(opened.getByRole("button", { name: "Save" })).toHaveCount(0);
  await backToDivision.click();
  await atDivision();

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
  await form.getByLabel("Division").fill(division);
  await form.getByLabel("Capacity").fill("10");
  await form.getByRole("button", { name: "Create division" }).click();
  await expect(form.getByRole("alert")).toContainText("already a division");
  await form.getByLabel("Division").fill(spare);
  await expect(form.getByRole("alert")).toHaveCount(0);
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
  // from a family's record the way back is that family
  await signOut(page);
  await signIn(page, "officer.lc@raiz.test");
  const db = postgres(process.env.DATABASE_URL!);
  const [{ familyId }] = await db`select family_id as "familyId" from student where full_name = ${names[0]!}`.finally(
    () => db.end(),
  );
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/families/${familyId}`);
    await page.getByTestId("children").getByRole("link", { name: names[0]! }).click();
    await page.getByTestId("opened").getByRole("link", { name: "Family" }).click();
    await expect(page).toHaveURL(new RegExp(`/families/${familyId}$`));
  }
  // an address that names anywhere else is not followed
  await page.goto(
    `${(await page.getByTestId("children").getByRole("link").first().getAttribute("href"))!.split("&from=")[0]}&from=https://example.test`,
  );
  await expect(page.getByTestId("opened")).toContainText(names[0]!);
  await expect(page.getByTestId("opened").locator("[data-back]")).toHaveAttribute("href", /^\/students\?/);
});

// Y7 (stage 5): a class of this year goes to one of next year's at once.
test.describe("classes for next year", () => {
  // the seed ends at 2027–2028, so next year is this spec's own, gone again with everything of it
  const sql = postgres(process.env.DATABASE_URL!);
  let year: string;
  test.beforeAll(async () => {
    const [made] = await sql`insert into academic_year (institution_id, label, start_date, end_date, term_months)
      values (${RLC}, '2028-2029', '2028-04-01', '2029-03-31', '{7,480,3584}') returning id`;
    year = made!.id;
  });
  test.afterAll(async () => {
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const places = tx`select id from enrolment where academic_year_id = ${year}`;
      await tx`delete from change_log where row_id in (${places}
        union select id from fee_plan where academic_year_id = ${year}
        union select id from division where academic_year_id = ${year}
        union select id from document where enrolment_id in (${places}))`;
      await tx`delete from email_send where enrolment_id in (${places})`;
      await tx`delete from document where enrolment_id in (${places})`;
      for (const table of ["enrolment", "fee_plan", "division"])
        await tx`delete from ${tx(table)} where academic_year_id = ${year}`;
      await tx`delete from academic_year where id = ${year}`;
    });
    await sql.end();
  });

  test("a coordinator moves a whole class: the child approved for next year goes, the other is counted", async ({
    page,
    browser,
  }) => {
    const names = [await submitForm(browser, "NextClass", "A"), await submitForm(browser, "NextClass", "B")];
    const from = `Now${RUN}`;
    const to = `Next${RUN}`;
    await signIn(page, "officer.lc@raiz.test");
    for (const name of names) {
      await confirmFromList(page, name);
      await page.getByRole("button", { name: "Approve" }).click();
      await expect(page.getByTestId("review-status")).toHaveText("Approved");
    }
    await signOut(page);

    const form = page.getByTestId("new-division");
    const create = async (grade: string, division: string) => {
      await page.getByLabel("Grade", { exact: true }).selectOption({ label: grade });
      await expect(page.getByTestId("divisions")).toContainText(`${grade} divisions`);
      await form.getByRole("button", { name: `New division in ${grade}`, expanded: false }).click();
      await form.getByLabel("Division").fill(division);
      await form.getByLabel("Capacity").fill("25");
      await form.getByRole("button", { name: "Create division" }).click();
      await expect(page.getByRole("status").filter({ hasText: `Division ${division} created.` })).toBeVisible();
    };

    // this year's class of the two
    await signIn(page, "coordinator@raiz.test");
    await page.goto("/divisions");
    await expect(page.getByRole("link", { name: "Move a whole class" })).toHaveCount(0); // this year's page
    await create("Grade 3", from);
    const queue = page.getByTestId("queue");
    for (const name of names) await page.getByLabel(`Select ${name}`).check();
    await queue.locator('select[name="divisionId"]').selectOption({ label: from });
    await queue.getByRole("button", { name: "Allocate" }).click();
    await expect(page.getByRole("status").filter({ hasText: `Allocated 2 to ${from}.` })).toBeVisible();

    // the first child's place of next year, approved: their place of this year again, a grade up
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`; // re-registration's own journey is its spec's
      const [was] = await tx`select e.id, e.fee_plan_id from enrolment e join student s on s.id = e.student_id
        where s.full_name = ${names[0]!}`;
      const [grade] = await tx`select id, program_id from grade where institution_id = ${RLC} and name = 'GRADE-4'`;
      const [plan] = await tx`insert into fee_plan
        select (jsonb_populate_record(p, jsonb_build_object('id', gen_random_uuid(), 'academic_year_id', ${year}::uuid,
          'grade_id', ${grade!.id}::uuid, 'admission_type', 're_registration', 'months_from', '2028-04-01'))).*
        from fee_plan p where p.id = ${was!.fee_plan_id} returning id`;
      await tx`insert into enrolment
        select (jsonb_populate_record(e, jsonb_build_object('id', gen_random_uuid(), 'academic_year_id', ${year}::uuid,
          'grade_id', ${grade!.id}::uuid, 'program_id', ${grade!.program_id}::uuid, 'fee_plan_id', ${plan!.id}::uuid,
          'application_id', null, 'admission_type', 're_registration', 'admission_date', '2028-04-01',
          'status', 'approved', 'division_id', null, 'allocated_by', null, 'allocated_at', null))).*
        from enrolment e where e.id = ${was!.id}`;
    });

    // Allocation has the year too: the child waits under it until a class is given
    await page.goto("/allocate");
    await page.getByRole("combobox", { name: "School year" }).selectOption({ label: "2028–2029" });
    await page.waitForURL(/year=2028-2029/);
    await expect(page.getByTestId("allocate")).toContainText(names[0]!);
    await expect(page.getByTestId("allocate")).not.toContainText(names[1]!);

    await page.goto("/divisions");
    await page.getByLabel("School year").selectOption({ label: "2028–2029" });
    await page.waitForURL(/year=2028-2029/);
    await page.getByRole("link", { name: "Move a whole class" }).click();
    const dialog = page.getByRole("dialog", { name: "Move a whole class" });
    await dialog.getByLabel("From, this year").selectOption({ label: `Grade 3 ${from}` });
    await expect(dialog).toContainText("Next year has no division for this class yet.");
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await expect(dialog).toBeHidden();

    await create("Grade 4", to);
    await page.getByRole("link", { name: "Move a whole class" }).click();
    await dialog.getByLabel("From, this year").selectOption({ label: `Grade 3 ${from}` });
    await page.waitForURL(/from=/);
    await dialog.getByLabel("To, next year").selectOption({ label: `Grade 4 ${to}, 0 of 25` });
    await expect(dialog).toContainText("Of 2 children");
    await expect(dialog.getByRole("row").filter({ hasText: "they move now" })).toContainText("1");
    await expect(dialog.getByRole("row").filter({ hasText: "Not answered yet" })).toContainText("1");
    await page.setViewportSize({ width: 375, height: 800 });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    // the counts are what the window is for: none is off to the side on a phone
    await expect(dialog.getByRole("cell", { name: "1", exact: true }).first()).toBeInViewport({ ratio: 0.9 });
    await page.setViewportSize({ width: 1280, height: 800 });
    await dialog.getByRole("button", { name: "Move 1 child" }).click();
    await expect(page.getByRole("status").filter({ hasText: `Allocated 1 to ${to}.` })).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId("divisions").getByRole("row").filter({ hasText: to })).toContainText(
      `Grade 3 ${from}`,
    );
    await page.getByRole("link", { name: to, exact: true }).click();
    await expect(page.getByTestId("capacity")).toHaveText("1 of 25 allocated");
    await expect(page.getByTestId("roll")).toContainText(names[0]!);
  });
});
