import "./setup";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import {
  changeLog,
  hrListItem,
  hrSetting,
  institution,
  staffFile,
  staffMember,
  staffSalary,
  staffSalaryAllowance,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { isUaeIban } from "@/lib/hr/iban";
import { cleanBooks, SUPER, testBooks, type TestBooks } from "./books";
import { broken, OFFICER } from "./forms";
import { cleanStaff, iban, listItem, staffValues, testStaff } from "./staff";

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
const add = (values: typeof staffMember.$inferInsert) =>
  withActor(SUPER, "test", (tx) => tx.insert(staffMember).values(values).returning({ id: staffMember.id }));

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

describe("a staff record", () => {
  it("takes a name alone, as Masters had it", async () => {
    expect(await broken(add({ institutionId: a.id, fullName: "Ms Example" }))).toBe("");
  });
  it.each(["dob", "gender", "nationality", "mobile", "emergencyMobile", "jobTitleId", "departmentId", "bank", "iban"])(
    "with a joining date, is refused without its %s",
    async (column) => {
      expect(await broken(add({ ...(await staffValues(a.id)), [column]: null }))).toBe("staff_member_complete");
    },
  );
  it("with everything it needs is taken, and a blank is not a detail", async () => {
    expect(await broken(add(await staffValues(a.id)))).toBe("");
    expect(await broken(add(await staffValues(a.id, { bank: "  " })))).toBe("staff_member_complete");
  });
  it.each<[string, Partial<typeof staffMember.$inferInsert>]>([
    ["staff_member_iban", { iban: "AE07 0331 2345 6789 0123 456" }],
    ["staff_member_ministry_no", { ministryNo: "123" }],
    ["staff_member_email_trimmed", { email: " khadija@example.com" }],
    ["staff_member_photo", { photoPath: "students/1/photo.jpg" }],
    ["staff_member_left", { lastDay: "2027-10-15" }],
    ["staff_member_left", { lastDay: "2025-01-14", leavingReason: "resigned" }],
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
    expect(await broken(add(await staffValues(a.id, { jobTitleId: foreign })))).toBe("staff_member_job_title_fk");
    const department = await listItem(a.id, "department", "Office");
    expect(await refused(add(await staffValues(a.id, { jobTitleId: department })))).toBe("staff_member_wrong_list");
  });
});

describe("salary, documents and the bank details", () => {
  it("a salary starts on the 1st, once a month, with the institution's own allowances", async () => {
    const id = await testStaff(a.id);
    const salary = (fromMonth: string) =>
      withActor(SUPER, "test", (tx) =>
        tx.insert(staffSalary).values({ staffId: id, fromMonth, basic: 2500 }).returning({ id: staffSalary.id }),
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
      broken(withActor(SUPER, "test", (tx) => tx.insert(staffFile).values({ staffId: id, kind: "visa", ...v })));
    expect(await file({})).toBe("staff_file_has");
    expect(await file({ path: `students/${id}/visa.pdf` })).toBe("staff_file_path");
    expect(await file({ expiresOn: "2027-11-09" })).toBe("");
    expect(await file({ number: "1" })).toBe("staff_file_staff_kind");
  });
  it("the account salaries leave is the institution's own", async () => {
    const set = (paysFromId: string) =>
      broken(withActor(SUPER, "test", (tx) => tx.insert(hrSetting).values({ institutionId: a.id, paysFromId })));
    expect(await set(b.account.cash)).toBe("hr_setting_pays_from_fk");
    expect(await set(a.account.cash)).toBe("");
  });
  it("every change is in the log with who made it", async () => {
    const id = await testStaff(a.id);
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

it("the tests' own IBANs fit", () => {
  for (const n of [1, 2, 9999]) expect(isUaeIban(iban(n))).toBe(true);
});
