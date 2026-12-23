import "./setup";
import { and, eq, ne, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, type Tx } from "@/lib/db/client";
import {
  appraisal,
  changeLog,
  holiday,
  hrListItem,
  hrSetting,
  institution,
  salaryAdjustment,
  salaryAdvance,
  salaryLine,
  salaryPaid,
  salaryPart,
  salaryRun,
  staffEmployment,
  staffFile,
  staffLeave,
  staffMember,
  staffSalary,
  staffSalaryAllowance,
  staffWarning,
  userProfile,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { cleanBooks, SUPER, testBooks, type TestBooks } from "./books";
import { broken, OFFICER } from "./forms";
import { pgError } from "@/lib/workflows/form";
import { addFile, cleanStaff, employ, iban, insertStaff, listItem, personOf, staffValues, testStaff, type StaffValues } from "./staff"; // prettier-ignore

// M18 task 1: what the database keeps about a staff record, whatever the code above it does (plan M18, decision 1).
let a: TestBooks;
let b: TestBooks;
beforeAll(async () => {
  [a, b] = [await testBooks("HRA", null), await testBooks("HRB", null)];
});
afterAll(async () => {
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
});

const refused = async (write: Promise<unknown>) => {
  try {
    await write;
    return "";
  } catch (e) {
    return (e as { cause?: { message?: string } }).cause?.message ?? (e as Error).message;
  }
};
const add = (values: StaffValues) => withActor(SUPER, "test", (tx) => insertStaff(tx, values));
/** What the database says to a write, which is undone also when it is taken. */
const tried = (write: (tx: Tx) => Promise<unknown>) =>
  withActor(SUPER, "test", async (tx) => {
    await write(tx);
    throw new Error("taken");
  }).catch((e: Error & { cause?: Error }) => pgError(e).constraint || (e.cause?.message ?? e.message));

describe("the short lists", () => {
  it("every institution has the drawing's lists, the older ones too", async () => {
    const counts = await db().execute<{ name: string; n: number }>(
      sql`select i.name, count(l.id)::int as n from ${institution} i left join ${hrListItem} l on l.institution_id = i.id
          where i.id in (${a.id}, ${b.id}) or i.short_code in ('RZG', 'RLC') group by i.id`,
    );
    expect(counts).toHaveLength(4);
    for (const { name, n } of counts) expect(n, name).toBeGreaterThanOrEqual(26);
  });
  it("a line's name changes, its list and institution never; the same name twice is refused", async () => {
    const id = await listItem(a.id, "job_title", "Office assistant");
    const set = (v: Partial<typeof hrListItem.$inferInsert>) =>
      withActor(SUPER, "test", (tx) => tx.update(hrListItem).set(v).where(eq(hrListItem.id, id)));
    expect(await refused(set({ kind: "department" }))).toBe("hr_list_item_fixed");
    expect(await refused(set({ institutionId: b.id }))).toBe("hr_list_item_fixed");
    expect(await broken(set({ name: "accountant" }))).toBe("hr_list_item_name");
    expect(await broken(set({ name: "Office assistant" }))).toBe("");
  });
});

// a login with its profile, its roles and what it has read; a plan with its lines and discounts; a salary with
// its allowances; and a staff record keeps its person when the login goes, as a family's login keeps its family's
const WITH_ITS_OWNER = [
  "bell_read <- user_profile",
  "circular_read <- user_profile",
  "discount <- fee_plan",
  "family_bell_read <- family",
  "family_circular_read <- family",
  "family_login <- auth.users (emptied)",
  "fee_plan_line <- fee_plan",
  "staff_access <- user_profile",
  "staff_member <- user_profile (emptied)",
  "staff_salary_allowance <- staff_salary",
  "user_profile <- auth.users",
];
describe("nothing is deleted along with something else (DR-53)", () => {
  it("only a login's own rows and a row's own parts go with what they belong to", async () => {
    const rows = await db().execute<{ what: string }>(
      sql`select c.conrelid::regclass || ' <- ' || c.confrelid::regclass || case c.confdeltype when 'n' then ' (emptied)' else '' end as what
          from pg_constraint c
          where c.contype = 'f' and c.connamespace = 'public'::regnamespace and c.confdeltype <> 'a'`,
    );
    expect(rows.map((r) => r.what).sort()).toEqual(WITH_ITS_OWNER);
  });
  it("who did something is kept when their login goes", async () => {
    const actor = crypto.randomUUID();
    const id = await testStaff(a.id);
    await db().execute(sql`insert into auth.users (id) values (${actor})`);
    await db().insert(userProfile).values({ userId: actor, fullName: "Example Leaver" });
    const [{ id: warning }] = await withActor(SUPER, "test", (tx) =>
      tx
        .insert(staffWarning)
        .values({ employmentId: id, givenOn: "2027-10-01", reason: "Example", addedBy: actor })
        .returning({ id: staffWarning.id }),
    );
    await db().execute(sql`delete from auth.users where id = ${actor}`);
    expect(await db().$count(userProfile, eq(userProfile.userId, actor))).toBe(0);
    const [kept] = await db().select().from(staffWarning).where(eq(staffWarning.id, warning));
    expect(kept.addedBy).toBe(actor);
  });
});

describe("a staff record", () => {
  it("takes a name alone, as Masters had it", async () => {
    expect(await broken(add({ institutionId: a.id, fullName: "Ms Example" }))).toBe("");
  });
  it.each(["dob", "gender", "nationality", "mobile", "emergencyMobile", "bank", "iban"])(
    "with a joining date, is refused without its %s",
    async (column) => {
      expect(await broken(add({ ...(await staffValues(a.id)), [column]: null }))).toBe("staff_member_complete");
    },
  );
  it.each(["jobTitleId", "departmentId"])("with a joining date, is refused without its %s", async (column) => {
    expect(await broken(add({ ...(await staffValues(a.id)), [column]: null }))).toBe("staff_employment_complete");
  });
  it("a bare name is not employed, and whoever is or was keeps their details", async () => {
    const { jobTitleId, departmentId, joinedOn } = await staffValues(a.id);
    const job = { institutionId: a.id, jobTitleId, departmentId, joinedOn };
    expect(await refused(add({ fullName: "Ms Example", ...job }))).toBe("staff_member_incomplete");
    const person = await personOf(await testStaff(a.id));
    const none = { dob: null, gender: null, nationality: null, mobile: null, emergencyMobile: null, bank: null, iban: null }; // prettier-ignore
    expect(await tried((tx) => tx.update(staffMember).set(none).where(eq(staffMember.id, person)))).toBe("staff_member_incomplete"); // prettier-ignore
  });
  it("with everything it needs is taken, and a blank is not a detail", async () => {
    expect(await broken(add(await staffValues(a.id)))).toBe("");
    expect(await broken(add(await staffValues(a.id, { bank: "  " })))).toBe("staff_member_complete");
  });
  it.each<[string, Partial<StaffValues>]>([
    ["staff_member_iban", { iban: "AE07 0331 2345 6789 0123 456" }],
    ["staff_employment_ministry_no", { ministryNo: "123" }],
    ["staff_member_email_trimmed", { email: " khadija@example.com" }],
    ["staff_member_photo", { photoPath: "students/1/photo.jpg" }],
    ["staff_employment_left", { lastDay: "2027-10-15" }],
    ["staff_employment_left", { lastDay: "2025-01-14", leavingReason: "resigned" }],
  ])("%s refuses %o", async (constraint, over) => {
    expect(await broken(add(await staffValues(a.id, over)))).toBe(constraint);
  });
  it("one email, whatever its letter case, and one login are one person's", async () => {
    expect(await broken(add(await staffValues(a.id, { email: "one@example.com", userId: OFFICER })))).toBe("");
    expect(await broken(add(await staffValues(b.id, { email: "ONE@example.com" })))).toBe("staff_member_email");
    expect(await broken(add(await staffValues(b.id, { userId: OFFICER })))).toBe("staff_member_user_id_unique");
  });
  it("its job title and department are its own institution's, from the right list", async () => {
    const foreign = await listItem(b.id, "job_title", "Office assistant");
    expect(await broken(add(await staffValues(a.id, { jobTitleId: foreign })))).toBe("staff_employment_job_title_fk");
    const department = await listItem(a.id, "department", "Office");
    expect(await refused(add(await staffValues(a.id, { jobTitleId: department })))).toBe("staff_employment_wrong_list");
  });
});

describe("the person and the employment apart (ADR-051)", () => {
  const HANGS_ON: [string, (tx: Tx, employmentId: string) => Promise<unknown>][] = [
    ["salary", (tx, employmentId) => tx.insert(staffSalary).values({ employmentId, fromMonth: "2026-01-01", basic: 1 })], // prettier-ignore
    ["leave", (tx, employmentId) => tx.insert(staffLeave).values({ employmentId, fromDate: "2026-01-05", toDate: "2026-01-05" })], // prettier-ignore
    ["bonus", (tx, employmentId) => tx.insert(salaryAdjustment).values({ employmentId, kind: "bonus", month: "2027-10-01", fils: 1, what: "Open day" })], // prettier-ignore
    ["advance", (tx, employmentId) => tx.insert(salaryAdvance).values({ employmentId, institutionId: a.id, fils: 1, months: 1, firstMonth: "2027-10-01", addedOn: "2027-10-01" })], // prettier-ignore
    ["appraisal", (tx, employmentId) => tx.insert(appraisal).values({ employmentId, fromMonth: "2026-01-01", toMonth: "2026-12-01", startedOn: "2027-01-04" })], // prettier-ignore
    ["warning", (tx, employmentId) => tx.insert(staffWarning).values({ employmentId, givenOn: "2027-10-06", reason: "Late" })], // prettier-ignore
    ["slip", (tx, employmentId) => slip(tx, { employmentId })],
  ];
  /** September's run at `a`, with one line. */
  const slip = async (tx: Tx, line: { employmentId: string; institutionId?: string }) => {
    const [run] = await tx
      .insert(salaryRun)
      .values({ institutionId: a.id, kind: "month", month: "2027-09-01", finalizedOn: "2027-09-30" })
      .returning();
    const [made] = await tx.insert(salaryLine).values({
      ...{ runId: run.id, institutionId: a.id, month: "2027-09-01", basic: 100, allowances: 0, leave: 0, bonus: 0, deduction: 0 },
      ...{ arrears: 0, advance: 0, pay: 100, net: 100, carried: 0, byHand: true, snapshot: {} },
      ...line,
    }).returning(); // prettier-ignore
    return { run: run.id, line: made.id };
  };
  const earlier = async (id: string) => {
    const [e] = await db()
      .select()
      .from(staffEmployment)
      .where(and(eq(staffEmployment.staffId, await personOf(id)), ne(staffEmployment.id, id)));
    return e;
  };

  it.each(HANGS_ON)("a %s hangs on the employment; the person in its place is refused", async (_, write) => {
    const id = await testStaff(a.id);
    const person = await personOf(id);
    expect(await tried((tx) => write(tx, person))).toMatch(/employment.*_fk$/);
    expect(await tried((tx) => write(tx, id))).toBe("taken");
  });

  it("one employer at a time, at one institution and across both; the next one starts the day after", async () => {
    const person = await personOf(await testStaff(a.id, { lastDay: "2027-10-15", leavingReason: "resigned" }));
    for (const { id } of [a, b]) {
      expect(await tried((tx) => employ(tx, person, id, { joinedOn: "2027-10-15" }))).toBe("staff_employment_one");
      expect(await tried((tx) => employ(tx, person, id, { joinedOn: "2027-10-16" }))).toBe("taken");
      // one that is over, inside another
      const inside = { joinedOn: "2026-01-05", lastDay: "2026-02-05", leavingReason: "resigned" as const };
      expect(await tried((tx) => employ(tx, person, id, inside))).toBe("staff_employment_one");
    }
    const working = await personOf(await testStaff(a.id));
    expect(await tried((tx) => employ(tx, working, b.id, { joinedOn: "2028-01-03" }))).toBe("staff_employment_one");
  });

  it("an employment never changes its person or its institution", async () => {
    const [id, other] = [await testStaff(a.id), await testStaff(a.id)];
    const set = (v: Partial<typeof staffEmployment.$inferInsert>) =>
      tried((tx) => tx.update(staffEmployment).set(v).where(eq(staffEmployment.id, id)));
    expect(await set({ institutionId: b.id })).toBe("staff_employment_fixed");
    expect(await set({ staffId: await personOf(other) })).toBe("staff_employment_fixed");
    expect(await set({ ministryNo: "00000000000001" })).toBe("taken");
  });

  it("an Emirates ID is one person's, an IBAN may be two people's", async () => {
    const [one, two] = [await testStaff(a.id), await testStaff(b.id, { iban: iban(8888) })];
    const card = { kind: "emirates_id" as const, number: "784-1990-0000000-1" };
    await withActor(SUPER, "test", (tx) => addFile(tx, one, card));
    expect(await tried((tx) => addFile(tx, two, card))).toBe("staff_file_emirates_id");
    expect(await tried((tx) => addFile(tx, two, { ...card, number: "784-1990-0000000-2" }))).toBe("taken");
    expect(await broken(add(await staffValues(a.id, { iban: iban(8888) })))).toBe("");
  });

  it("a visa names the employment it was issued for, a passport never does", async () => {
    const id = await testStaff(a.id);
    const staffId = await personOf(id);
    const file = (v: Pick<typeof staffFile.$inferInsert, "kind" | "employmentId">) =>
      tried((tx) => tx.insert(staffFile).values({ staffId, expiresOn: "2028-01-01", ...v }));
    expect(await file({ kind: "visa" })).toBe("staff_file_of");
    expect(await file({ kind: "passport", employmentId: id })).toBe("staff_file_of");
    expect(await file({ kind: "visa", employmentId: await testStaff(a.id) })).toBe("staff_file_employment_fk");
    expect(await file({ kind: "visa", employmentId: id })).toBe("taken");
  });

  it("salaries stay inside one institution and one employment, down to the account they leave from (DR-21)", async () => {
    const [here, there] = [await testStaff(a.id), await testStaff(b.id)];
    expect(await tried((tx) => slip(tx, { employmentId: there }))).toBe("salary_line_employment_fk");
    expect(await tried((tx) => slip(tx, { employmentId: there, institutionId: b.id }))).toBe("salary_line_run_fk");
    const pay = (v: Partial<typeof salaryPaid.$inferInsert>) =>
      tried(async (tx) => {
        const { run } = await slip(tx, { employmentId: here });
        await tx.insert(salaryPaid).values({ runId: run, institutionId: a.id, paidOn: "2027-10-01", ...v });
      });
    expect(await pay({ bankFrom: b.account.cash })).toBe("salary_paid_bank_from_fk");
    expect(await pay({ handFrom: b.account.cash })).toBe("salary_paid_hand_from_fk");
    expect(await pay({ institutionId: b.id })).toBe("salary_paid_run_fk");
    expect(await pay({ handFrom: a.account.cash })).toBe("taken");
    const advance = { employmentId: here, fils: 1, months: 1, firstMonth: "2027-10-01", addedOn: "2027-10-01" };
    expect(await tried((tx) => tx.insert(salaryAdvance).values({ ...advance, institutionId: b.id }))).toBe("salary_advance_employment_fk"); // prettier-ignore
    const part = (whose: string) =>
      tried(async (tx) => {
        const { line } = await slip(tx, { employmentId: here });
        const leave = { employmentId: whose, fromDate: "2020-03-03", toDate: "2020-03-03" };
        const [{ id: leaveId }] = await tx.insert(staffLeave).values(leave).returning({ id: staffLeave.id });
        await tx
          .insert(salaryPart)
          .values({ lineId: line, employmentId: here, month: "2027-09-01", leaveId, fils: -1 });
      });
    expect(await part((await earlier(here)).id)).toBe("salary_part_leave_fk"); // the same person's, another employment's
    expect(await part(here)).toBe("taken");
  });
});

describe("salary, documents and the bank details", () => {
  it("a salary starts on the 1st, once a month, with the institution's own allowances", async () => {
    const id = await testStaff(a.id);
    const salary = (fromMonth: string) =>
      withActor(SUPER, "test", (tx) =>
        tx.insert(staffSalary).values({ employmentId: id, fromMonth, basic: 2500 }).returning({ id: staffSalary.id }),
      );
    expect(await broken(salary("2025-01-01"))).toBe("staff_salary_staff_month");
    expect(await broken(salary("2027-11-15"))).toBe("staff_salary_month");
    const [raise] = await salary("2027-11-01");
    const allowance = async (allowanceId: string) =>
      refused(
        withActor(SUPER, "test", (tx) =>
          tx.insert(staffSalaryAllowance).values({ salaryId: raise.id, allowanceId, amount: 100 }),
        ),
      );
    expect(await allowance(await listItem(b.id, "allowance", "Housing"))).toBe("staff_salary_wrong_list");
    expect(await allowance(await listItem(a.id, "department", "Office"))).toBe("staff_salary_wrong_list");
    expect(await allowance(await listItem(a.id, "allowance", "Housing"))).toBe("");
  });
  it("a document has something in it, one of each kind", async () => {
    const id = await testStaff(a.id);
    const file = (v: Partial<typeof staffFile.$inferInsert>) =>
      broken(withActor(SUPER, "test", (tx) => addFile(tx, id, { kind: "visa", ...v })));
    expect(await file({})).toBe("staff_file_has");
    expect(await file({ path: `students/${id}/visa.pdf` })).toBe("staff_file_path");
    expect(await file({ expiresOn: "2027-11-09" })).toBe("");
    expect(await file({ number: "1" })).toBe("staff_file_staff_kind");
  });
  it("a leave, a warning and a holiday are switched off, never deleted (DR-36)", async () => {
    const employmentId = await testStaff(a.id);
    const day = { fromDate: "2027-10-05", toDate: "2027-10-05" };
    const rows: [string, (tx: Tx) => Promise<unknown>][] = [
      ["staff_leave", (tx) => tx.insert(staffLeave).values({ employmentId, ...day })],
      [
        "staff_warning",
        (tx) => tx.insert(staffWarning).values({ employmentId, givenOn: "2027-10-06", reason: "Late" }),
      ],
      ["holiday", (tx) => tx.insert(holiday).values({ institutionId: a.id, ...day, name: "Example day" })],
    ];
    for (const [table, add] of rows)
      expect(
        await tried(async (tx) => {
          await add(tx);
          await tx.execute(sql`delete from ${sql.identifier(table)}`);
        }),
      ).toBe(`${table} rows are kept: a correction is a new row`);
  });
  it("the account salaries leave is the institution's own", async () => {
    const set = (paysFromId: string) =>
      broken(withActor(SUPER, "test", (tx) => tx.insert(hrSetting).values({ institutionId: a.id, paysFromId })));
    expect(await set(b.account.cash)).toBe("hr_setting_pays_from_fk");
    expect(await set(a.account.cash)).toBe("");
  });
  it("every change is in the log with who made it", async () => {
    const id = await personOf(await testStaff(a.id));
    await withActor(OFFICER, "unlock", (tx) =>
      tx
        .update(staffMember)
        .set({ iban: iban(9999) })
        .where(eq(staffMember.id, id)),
    );
    const log = await db().select().from(changeLog).where(eq(changeLog.rowId, id));
    expect(log.map((l) => [l.action, l.actorUserId, l.changedColumns])).toEqual([
      ["insert", SUPER, null],
      ["update", OFFICER, ["iban"]],
    ]);
  });
});
