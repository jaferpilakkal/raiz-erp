// See capture-hr.sh. Fills the local database through HR's own workflows, then photographs every screen.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type Page } from "@playwright/test";
import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "../../../lib/db/client";
import { appraisalsOf, pointsOf } from "../../../lib/db/hr/appraisals";
import { draftOf, salaryMonths, seenIn } from "../../../lib/db/hr/salaries";
import { salariesOf } from "../../../lib/db/hr/staff";
import { bookAccount, books, holiday, hrListItem, hrStart, staffAccess, staffEmployment, staffMember, userProfile } from "../../../lib/db/schema"; // prettier-ignore
import { withActor } from "../../../lib/db/with-actor";
import {
  addWarningInput,
  fillAppraisalInput,
  finalizeInput,
  finishAppraisalInput,
  paidInput,
  payAdvanceInput,
  startAppraisalInput,
} from "../../../lib/validators/hr";
import { fillAppraisal, finishAppraisal, finishStamp, startAppraisal } from "../../../lib/workflows/hr/appraisals";
import { finalizeLast, finalizeMonth, markPaid, payAdvance } from "../../../lib/workflows/hr/finalize";
import { addWarning } from "../../../lib/workflows/hr/warnings";
import { SUPER, yearAt } from "../../../tests/int/books";
import { advance, leaveTaken, octoberEntries, octoberStaff, unpaid, type Name } from "../../../tests/int/october";
import { addFile, personOf, testStaff } from "../../../tests/int/staff";
import { authUserFor } from "../../../tests/int/users";

if (!/@(127\.0\.0\.1|localhost):/.test(process.env.DATABASE_URL ?? "")) throw new Error("local database only");
const OUT = process.argv[2];
const BASE = "http://localhost:3100";
const PASSWORD = "Test-pass-12345"; // supabase/seed.sql, local only
const RLC = "22222222-2222-4222-8222-222222222222";
const RG = "11111111-1111-4111-8111-111111111111";
const on = (day: string) => void (process.env.CLOCK = `${day}T06:00:00Z`);
const ok = async (r: Promise<{ ok: boolean; error?: { message: string } }>) => {
  const { ok: fine, error } = await r;
  if (!fine) throw new Error(error?.message);
};

// ---- The people, as H2 lists them: title, department, joined, the login's role and address
const PEOPLE: Record<Name, [title: string, department: string, joined: string, role: string | null, email: string]> = {
  Maryam: ["Academic coordinator", "Academic", "2023-08-01", "academic_coordinator", "coordinator@raiz.test"],
  Ahmed: ["Teacher, Maths", "Academic", "2024-09-01", "teacher", "ahmed@raiz.test"],
  Omar: ["Teacher, Science", "Academic", "2025-01-15", "teacher", "omar@raiz.test"],
  Sara: ["Teacher, English", "Academic", "2025-12-19", "teacher", "sara@raiz.test"],
  Salma: ["Teacher, Islamic", "Academic", "2025-09-01", "teacher", "salma@raiz.test"],
  Yusuf: ["Teacher, Arabic", "Academic", "2024-09-01", "teacher", "yusuf@raiz.test"],
  Noor: ["Class teacher", "Academic", "2026-04-01", "teacher", "noor@raiz.test"],
  Bilal: ["Teacher, PE", "Academic", "2025-09-01", "teacher", "bilal@raiz.test"],
  Rana: ["HR officer", "Office", "2024-02-01", "hr", "hr.lc@raiz.test"],
  Lina: ["Accountant", "Office", "2025-03-01", "accountant", "lina@raiz.test"],
  Hana: ["Admission officer", "Office", "2025-06-01", "admission_officer", "officer.lc@raiz.test"],
  Khadija: ["Office assistant", "Office", "2027-10-18", null, "khadija@raiz.test"],
  Ibrahim: ["Office assistant", "Office", "2024-08-01", null, "ibrahim@raiz.test"],
};

/** A login with the seed's password, made as supabase/seed.sql makes them. */
async function login(email: string, name: string, role: string) {
  const [found] = await db().execute<{ id: string }>(sql`select id from auth.users where email = ${email}`);
  const id = found?.id ?? crypto.randomUUID();
  if (!found) {
    await db().execute(sql`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
      values ('00000000-0000-0000-0000-000000000000', ${id}, 'authenticated', 'authenticated', ${email},
        extensions.crypt(${PASSWORD}, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')`); // prettier-ignore
    await db().execute(sql`insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), ${id}, ${id}, 'email', jsonb_build_object('sub', ${id}::text, 'email', ${email}::text, 'email_verified', true), now(), now(), now())`); // prettier-ignore
  }
  await withActor(SUPER, "pictures", async (tx) => {
    await tx.insert(userProfile).values({ userId: id, fullName: name }).onConflictDoNothing();
    await tx.update(userProfile).set({ fullName: name }).where(eq(userProfile.userId, id));
    await tx
      .insert(staffAccess)
      .values({ userId: id, institutionId: RLC, role: role as never })
      .onConflictDoNothing();
  });
  return id;
}

async function fill() {
  on("2027-09-10");
  const bank = await withActor(SUPER, "pictures", async (tx) => {
    const account = { institutionId: RLC, type: "bank" as const, name: "Example Bank" };
    const [{ id }] = await tx.insert(bookAccount).values(account).returning({ id: bookAccount.id });
    await tx.insert(books).values({ institutionId: RLC, goLive: "2027-09-01", startedBy: SUPER });
    await tx.insert(holiday).values([
      { institutionId: RLC, name: "National Day", fromDate: "2027-12-02", toDate: "2027-12-03" },
      { institutionId: RLC, name: "School holiday", fromDate: "2027-12-13", toDate: "2027-12-31" },
      { institutionId: RLC, name: "New Year", fromDate: "2028-01-01", toDate: "2028-01-01" },
    ]);
    return id;
  });
  const cash = (await db().select().from(bookAccount).where(and(eq(bookAccount.institutionId, RLC), eq(bookAccount.type, "cash"))))[0].id; // prettier-ignore
  const s = await octoberStaff(RLC);
  await yearAt(RLC); // 2027-2028, the drawing's
  const hamza = await testStaff(RG, { fullName: "Hamza Example", joinedOn: "2026-09-01" });
  await withActor(SUPER, "pictures", async (tx) => {
    await addFile(tx, hamza, { kind: "emirates_id", number: "784-0000-0000000-5", expiresOn: "2029-05-11" });
    const left = { lastDay: "2027-06-30", leavingReason: "resigned" as const, isActive: false };
    await tx.update(staffEmployment).set(left).where(eq(staffEmployment.id, hamza));
  });
  const users = {} as Record<Name, string>;
  for (const [n, [title, department, joinedOn, role, email]] of Object.entries(PEOPLE) as [Name, (typeof PEOPLE)[Name]][]) {
    if (role) users[n] = await login(email, `${n} Example`, role);
    const item = async (kind: "job_title" | "department", name: string) => {
      const [i] = await db().select().from(hrListItem).where(and(eq(hrListItem.institutionId, RLC), eq(hrListItem.kind, kind), eq(hrListItem.name, name))); // prettier-ignore
      if (!i) throw new Error(`no ${kind} ${name}`);
      return i.id;
    };
    const job = { jobTitleId: await item("job_title", title), departmentId: await item("department", department), joinedOn }; // prettier-ignore
    await withActor(SUPER, "pictures", async (tx) => {
      const person = await personOf(s[n], tx);
      await tx.update(staffMember).set({ email, userId: users[n] ?? null }).where(eq(staffMember.id, person));
      await tx.update(staffEmployment).set(job).where(eq(staffEmployment.id, s[n]));
      // the drawing's people worked nowhere before: the one the tests give everybody goes
      await tx.delete(staffEmployment).where(and(eq(staffEmployment.staffId, person), ne(staffEmployment.id, s[n])));
    });
  } // prettier-ignore
  await withActor(SUPER, "pictures", async (tx) => {
    // 600 of everybody's allowances is transport; Omar had a raise in September
    await tx.execute(sql`insert into staff_salary_allowance (salary_id, allowance_id, amount)
      select a.salary_id, t.id, 600 from staff_salary_allowance a join hr_list_item h on h.id = a.allowance_id
        join hr_list_item t on t.institution_id = h.institution_id and t.kind = 'allowance' and t.name = 'Transport'
        join staff_salary y on y.id = a.salary_id join staff_employment m on m.id = y.employment_id
      where m.institution_id = ${RLC} and h.name = 'Housing'`);
    await tx.execute(sql`update staff_salary_allowance a set amount = a.amount - 600 from hr_list_item h, staff_salary y, staff_employment m
      where h.id = a.allowance_id and h.name = 'Housing' and y.id = a.salary_id and m.id = y.employment_id and m.institution_id = ${RLC}`);
    await tx.execute(sql`with y as (insert into staff_salary (employment_id, from_month, basic) values (${s.Omar}, '2027-09-01', 3400) returning id, employment_id)
      insert into staff_salary_allowance (salary_id, allowance_id, amount) select y.id, a.allowance_id, a.amount
      from y join staff_salary o on o.employment_id = y.employment_id and o.from_month = '2025-01-01' join staff_salary_allowance a on a.salary_id = o.id`); // prettier-ignore
    await tx.execute(sql`update staff_salary set basic = 3100 where employment_id = ${s.Omar} and from_month = '2025-01-01'`);
    const omar = await personOf(s.Omar, tx);
    await tx.update(staffMember).set({ gender: "male", dob: "1992-03-03", nationality: "Jordanian" }).where(eq(staffMember.id, omar)); // prettier-ignore
    await tx.update(staffEmployment).set({ probationEnds: "2025-07-14" }).where(eq(staffEmployment.id, s.Omar));
    const before = { joinedOn: "2023-09-01", lastDay: "2025-01-14", leavingReason: "moved" as const, isActive: false };
    await tx.insert(staffEmployment).values({ staffId: omar, institutionId: RG, ...before }); // from before Raiz
    await tx.update(staffEmployment).set({ contractEnds: "2027-12-18" }).where(eq(staffEmployment.id, s.Sara));
    const papers: Partial<Record<Name, string>> = { Bilal: "2027-10-20", Omar: "2029-02-02" };
    for (const [i, n] of (Object.keys(PEOPLE) as Name[]).entries()) {
      if (n === "Yusuf") continue; // HR has asked for this one
      const number = `784-0000-00000${String(i).padStart(2, "0")}-0`; // one person's alone
      const path = n === "Omar" ? `staff/${omar}/emirates_id.pdf` : null;
      await addFile(tx, s[n], { kind: "emirates_id", number, expiresOn: papers[n] ?? "2029-05-11", path });
    }
    for (const [kind, expiresOn] of [["visa", "2027-11-09"], ["passport", "2031-05-11"], ["work_permit", "2029-01-30"]] as const) // prettier-ignore
      await addFile(tx, s.Omar, { kind, expiresOn, path: `staff/${omar}/${kind}.pdf` });
  });

  // September, before the drawing's month
  const payOut = (id: string, date: string) => ok(payAdvance(SUPER, id, payAdvanceInput.parse({ date, from: bank })));
  await payOut(await advance(RLC, s.Ahmed, "1000", 2, "2027-09"), "2027-09-10");
  on("2027-09-29");
  await finalize("2027-09");
  on("2027-10-01");
  await paid("2027-10-01", bank, cash);

  // a year of appraisals, each started, filled in and finished on its days
  const appraise = async (n: Name, from: string, to: string, started: string, marks: number[], filled?: string, finished?: string) => {
    on(started);
    const hr = n === "Rana" ? SUPER : users.Rana; // nobody has a hand in their own
    await ok(startAppraisal(hr, startAppraisalInput.parse({ employmentId: s[n], from, to })));
    const x = (await appraisalsOf(s[n])).find((a) => a.state !== "finished")!;
    if (!filled) return;
    on(filled);
    const points = await pointsOf(RLC, x.held);
    const input = fillAppraisalInput.parse({
      marks: Object.fromEntries(points.map((p, i) => [p.id, marks[i]])),
      wentWell: "Children look forward to her lessons.",
      improve: "Send the weekly plan on time.",
    });
    const by = PEOPLE[n][3] === "teacher" ? authUserFor(users.Maryam, "academic_coordinator", RLC) : n === "Rana" || n === "Maryam" ? authUserFor(SUPER, "super_admin") : authUserFor(users.Rana, "hr", RLC); // prettier-ignore
    await ok(fillAppraisal(by, x.id, input));
    if (!finished) return;
    on(finished);
    const seen = finishStamp((await appraisalsOf(s[n])).find((a) => a.id === x.id)!, await salariesOf(s[n]));
    await ok(finishAppraisal(hr, x.id, finishAppraisalInput.parse({ seen })));
  }; // prettier-ignore
  await appraise("Bilal", "2025-09", "2026-08", "2026-10-01", [4, 4, 3, 4, 4], "2026-10-12", "2026-10-20");
  await appraise("Omar", "2026-01", "2026-12", "2027-01-04", [4, 5, 4, 5, 4], "2027-01-11", "2027-01-14");
  await appraise("Rana", "2026-02", "2027-01", "2027-02-01", [5, 5, 4, 5, 4], "2027-02-05", "2027-02-08");
  await appraise("Maryam", "2026-03", "2027-02", "2027-03-01", [5, 4, 5, 4, 5], "2027-03-04", "2027-03-08");
  await appraise("Lina", "2026-04", "2027-03", "2027-04-01", [4, 4, 5, 4, 4], "2027-04-06", "2027-04-08");
  await appraise("Yusuf", "2026-04", "2027-03", "2027-04-01", [4, 4, 4, 4, 3], "2027-04-06", "2027-04-09");
  await appraise("Hana", "2026-06", "2027-05", "2027-06-01", [4, 4, 4, 4, 4], "2027-06-03", "2027-06-07");
  await appraise("Sara", "2026-06", "2027-05", "2027-06-01", [5, 4, 4, 4, 5], "2027-06-04", "2027-06-07");
  await appraise("Ahmed", "2025-10", "2026-09", "2026-11-02", [4, 4, 4, 5, 4], "2026-11-05", "2026-11-09");
  await appraise("Ahmed", "2026-10", "2027-09", "2027-10-11", []);
  await appraise("Salma", "2026-09", "2027-08", "2027-10-11", [4, 5, 4, 4, 4], "2027-10-22");

  on("2027-10-06");
  await ok(addWarning(users.Rana, addWarningInput.parse({ employmentId: s.Bilal, givenOn: "2027-10-06", reason: "Late three times in one week" }))); // prettier-ignore
  on("2027-10-14");
  await leaveTaken(RLC, s.Yusuf, "2027-09-30", { length: "half" }, unpaid("basic"));
  await payOut(await octoberEntries(RLC, s), "2027-10-14");
  await leaveTaken(RLC, s.Sara, "2027-10-12", { to: "2027-10-13" }, { decision: "paid_medical", certificate: "on" });
  on("2027-10-25");
  await leaveTaken(RLC, s.Yusuf, "2027-10-25");
  await leaveTaken(RLC, s.Sara, "2027-11-01", { to: "2027-12-10", long: "on" });
  await advance(RLC, s.Salma, "1200", 3, "2027-11");
  // the moments the database stamped itself say today's real date
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(sql`update staff_leave set entered_by = ${users.Maryam} where entered_by = ${SUPER} and from_date not in ('2027-10-12', '2027-10-05') `);
    await tx.execute(sql`update staff_leave set entered_by = ${users.Rana} where entered_by = ${SUPER}`);
    await tx.execute(sql`update staff_leave set entered_at = least(from_date, date '2027-10-25') + time '08:10'`);
    await tx.execute(sql`update salary_run set finalized_at = finalized_on + time '15:10'`);
    await tx.execute(sql`update salary_paid set paid_at = paid_on + time '10:20'`);
    await tx.execute(sql`update salary_advance set added_at = added_on + time '09:15', paid_at = paid_on + time '11:40'`);
    await tx.execute(sql`update appraisal set moved_at = coalesce(finished_on, filled_on, started_on) + time '12:05'`);
    await tx.execute(sql`update staff_warning set added_at = given_on + time '13:30'`);
  }); // prettier-ignore
  return { s, bank, cash, hamza: await personOf(hamza) };
}
const finalize = async (month: string) =>
  ok(finalizeMonth(SUPER, finalizeInput.parse({ institutionId: RLC, month, seen: seenIn(await draftOf(RLC, month)) })));
const paid = async (day: string, bankFrom: string, handFrom: string) => {
  const run = (await salaryMonths(RLC, day)).runs.find((r) => !r.paidOn)!;
  await ok(markPaid(SUPER, run.id, paidInput.parse({ paidOn: day, bankFrom, handFrom })));
};

// ---- The pictures
const SIZES = { "1440": [1440, 900], "375": [375, 812], "1536x600": [1536, 600] } as const;
let app: ChildProcess | undefined;
async function start(day: string) {
  app?.kill("SIGKILL");
  on(day);
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "3100"], { stdio: "ignore", env: process.env }); // prettier-ignore
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${BASE}/login`).then((r) => r.ok, () => false)) return; // prettier-ignore
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("the app did not start");
}

type Shot = [name: string, url: string, prep?: (page: Page) => Promise<unknown>];
const open = (name: string) => async (page: Page) => {
  await page.getByRole("switch", { name: `Unlock ${name}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Unlock", exact: true }).click();
  await page.waitForSelector('section[data-unlocked="true"] form');
  await page.locator('section[data-unlocked="true"]').first().scrollIntoViewIfNeeded();
};
const find = (name: string) => async (page: Page) => {
  await page.getByRole("searchbox").last().fill(name);
  await page.getByRole("button", { name: "Find" }).click();
  await page.getByRole("link", { name: "Add a new person" }).waitFor();
};
const bell = async (page: Page) => {
  await page.getByRole("button", { name: /^Notifications/ }).click();
};

async function shoot(email: string, shots: Shot[]) {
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

async function main() {
  const { s, bank, cash, hamza } = await fill();
  const all = await appraisalsOf(s.Salma);
  const hana = await appraisalsOf(s.Hana);
  const at = `institution=${RLC}`;
  const one = `/hr/staff/${s.Omar}`;
  await start("2027-10-25");
  await shoot(PEOPLE.Rana[4], [
    ["h1-dashboard", "/hr"],
    ["h1-bell", "/hr", bell],
    ["h2-staff", "/hr/staff"],
    ["h2-staff-inactive", "/hr/staff?status=inactive"],
    ["h3-profile", one],
    ["h3-profile-salary-open", one, open("Salary")],
    ["h3-profile-documents-open", one, open("Their documents")],
    ["h3-profile-invite", `/hr/staff/${s.Khadija}`],
    ["h4-find", "/hr/staff/new", find("Hamza")],
    ["h4-find-here", "/hr/staff/new", find("Omar")],
    ["h4-add-staff", "/hr/staff/new?new=1"],
    ["h4-start-known", `/hr/staff/new?${at}&person=${hamza}`],
    ["h5-remove-dialog", `${one}?dialog=remove`],
    ["h5-move-dialog", `${one}?dialog=remove`, (p) => p.getByLabel("Reason").selectOption("moved")],
    ["h5-last-salary", `/hr/staff/${s.Ibrahim}/last-salary`],
    ["h6-leave", "/hr/leave"],
    ["h6-add-leave-dialog", `/hr/leave?${at}&leave=add`],
    ["h6-verify-dialog", "/hr/leave", (p) => p.getByRole("link", { name: /^Verify the leave of Yusuf/ }).first().click()], // prettier-ignore
    ["h7-salaries", "/hr/salaries"],
    ["h7-bonus-dialog", `/hr/salaries?${at}&month=2027-10&add=bonus`],
    ["h7-deduction-dialog", `/hr/salaries?${at}&month=2027-10&add=deduction`],
    ["h7-arrear-dialog", `/hr/salaries?${at}&month=2027-10&add=arrear`],
    ["h7-where-from-dialog", `/hr/salaries?${at}&month=2027-10&who=${s.Noor}&figure=leave`],
    ["h8-finalize-dialog", `/hr/salaries?${at}&month=2027-10&finalize=1`],
    ["h9-advances", "/hr/advances"],
    ["h9-add-advance-dialog", `/hr/advances?${at}&add=1`],
    ["h10-appraisals", "/hr/appraisals"],
    ["h10-start-dialog", `/hr/appraisals?${at}&start=1`],
    ["h10-to-finish", `/hr/appraisals/${all[0].id}`],
    ["h10-finish-dialog", `/hr/appraisals/${all[0].id}?dialog=finish`],
    ["h10-finished", `/hr/appraisals/${hana[0].id}`],
    ["h11-warnings", "/hr/warnings"],
    ["h11-add-warning-dialog", `/hr/warnings?${at}&add=1`],
    ["h13-setup", "/hr/setup"],
    ["h13-setup-lists-open", "/hr/setup", open("Short lists")],
  ]);
  const ahmed = (await appraisalsOf(s.Ahmed)).find((a) => a.state === "to_fill")!;
  await shoot(PEOPLE.Maryam[4], [
    ["coordinator-bell", "/dashboard", bell],
    ["h10-fill-in", `/hr/appraisals/${ahmed.id}`],
    ["coordinator-leave", "/hr/leave"],
  ]);
  await shoot(PEOPLE.Omar[4], [
    ["h12-my-page", "/my"],
    ["h12-bell", "/my", bell],
  ]);
  await shoot("admin@raiz.test", [
    ["admin-h1", `/hr?${at}`],
    ["admin-roles-open", one, open("Login and roles")],
    ["admin-h13-once", "/hr/setup"],
  ]);
  await shoot(PEOPLE.Lina[4], [
    ["accounts-a1", "/accounts"],
    ["accounts-a6", "/accounts/owed"],
    ["accountant-bell", "/accounts", bell],
  ]);

  // Friday 29 October: both are finalized, then paid
  on("2027-10-29");
  await ok(finalizeLast(SUPER, s.Ibrahim, { seen: seenIn(await draftOf(RLC, "2027-10", { only: s.Ibrahim })) }));
  await finalize("2027-10");
  await start("2027-10-29");
  await shoot(PEOPLE.Rana[4], [
    ["h1-after-finalize", "/hr"],
    ["h5-last-salary-finalized", `/hr/staff/${s.Ibrahim}/last-salary`],
    ["h8-finalized", "/hr/salaries"],
    ["h8-paid-dialog", `/hr/salaries?${at}&month=2027-10&paid=1`],
  ]);
  await paid("2027-10-29", bank, cash);
  await shoot(PEOPLE.Rana[4], [
    ["h8-paid", `/hr/salaries?${at}&month=2027-10`],
    ["h9-advances-recovered", `/hr/advances?${at}&state=recovered`],
  ]);
  await shoot(PEOPLE.Omar[4], [["h12-my-page-october", "/my"]]);
  await shoot(PEOPLE.Lina[4], [
    ["accounts-entries", "/accounts/entries"],
    ["accounts-month-sheet", `/hr/salaries?${at}&month=2027-10`],
  ]);
  // HR has started: the logins left over wait for a record
  await withActor(SUPER, "pictures", (tx) => tx.insert(hrStart).values({ confirmedBy: SUPER }));
  await shoot("admin@raiz.test", [["admin-h13-loose", "/hr/setup"]]);
  app?.kill("SIGKILL");
  process.exit(0);
}
main().catch((e) => {
  app?.kill("SIGKILL");
  console.error(e);
  process.exit(1);
});
