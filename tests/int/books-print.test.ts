import "./setup";
import { desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { shown, SHOWS, total, type Show } from "@/lib/books/sheet";
import { sheet, transactions } from "@/lib/db/books/sheet";
import { db } from "@/lib/db/client";
import { dayClose, exportLog } from "@/lib/db/schema";
import { printSheet, printTransactions } from "@/lib/workflows/books/print";
import { ADMIN, cleanBooks, SUPER, testBooks, type TestBooks } from "./books";
import { DAY, fictionalMonth, GO_LIVE } from "./fictional-month";
import { authUserFor } from "./users";

// The two prints (design README, "Two prints"): the whole sheet, and a day's transactions as the filter shows them.
vi.mock("@/lib/db/applications", async (real) => ({
  ...(await real<typeof import("@/lib/db/applications")>()),
  today: () => "2027-10-14",
}));
let school: TestBooks;
let other: TestBooks;
beforeAll(async () => {
  [school, other] = [await testBooks("PRT", null), await testBooks("PRO", null)];
  await fictionalMonth(ADMIN, school.id, other.id);
}, 180_000);
afterAll(() => cleanBooks([school.id, other.id]));

const SETTLED = "2027-10-08"; // closed, with a payout settled and fees in
const as = (role: Parameters<typeof authUserFor>[1], at: TestBooks) => authUserFor(SUPER, role, at.id);
const last = async () => (await db().select().from(exportLog).orderBy(desc(exportLog.at)).limit(1))[0];
const books = () => ({ id: school.id, name: "", goLive: GO_LIVE, yearMonth: 4 });
const day = (on: string) => ({ by: "day" as const, key: on, label: "", title: "", from: on, to: on, ends: on });

describe("the transactions' print", () => {
  it("is the list as the filter shows it, and comes to the rows of the day's sheet", async () => {
    const s = await sheet(db(), books(), day(SETTLED));
    const all = await transactions(db(), books(), SETTLED);
    for (const show of [undefined, ...(Object.keys(SHOWS) as Show[])]) {
      const p = (await printTransactions(as("accountant", school), { institutionId: school.id, day: SETTLED, show }))!;
      expect(p).toMatchObject({ title: `${show ? SHOWS[show] : "Transactions"}, 8 Oct 2027`, closed: true });
      expect(p.list).toEqual(shown(all, show));
      if (show === "income" || show === "other") expect(p.list.totals[show]).toBe(total(s.rows[show]));
      if (show === "expenses") expect(0 - p.list.totals[show]).toBe(total(s.rows[show]));
      expect(await last()).toMatchObject({
        what: "accounts_transactions",
        actorUserId: SUPER,
        filters: { institutionId: school.id, day: SETTLED, show: show ?? "all" },
        rowCount: p.list.rows.length,
      });
    }
  });
  it("says when the day is open", async () => {
    const p = await printTransactions(ADMIN, { institutionId: school.id, day: DAY });
    expect(p).toMatchObject({ title: "Transactions, 14 Oct 2027", closed: false });
  });
});

describe("the sheet's print", () => {
  it("is the day's whole sheet, with who closed it", async () => {
    const p = (await printSheet(as("accountant", school), { institutionId: school.id, by: "day", on: SETTLED }))!;
    expect(p.sheet).toEqual(await sheet(db(), books(), day(SETTLED)));
    expect(p.listed).toEqual(await transactions(db(), books(), SETTLED));
    const [by] = await db().select({ at: dayClose.closedAt }).from(dayClose).where(eq(dayClose.day, SETTLED));
    expect(p.closedBy).toEqual({ name: "Demo Super Admin", at: by!.at });
    expect(await last()).toMatchObject({
      what: "accounts_sheet",
      filters: { institutionId: school.id, by: "day", from: SETTLED, to: SETTLED },
      rowCount: p.listed.length,
    });
  });
  it("of a longer time has its summary in place of the transactions", async () => {
    const p = (await printSheet(ADMIN, { institutionId: school.id, by: "month", on: "2027-09" }))!;
    expect([p.listed, p.closedBy]).toEqual([[], null]);
    expect(await last()).toMatchObject({
      filters: { by: "month", from: "2027-09-01", to: "2027-09-30" },
      rowCount: p.sheet.parts.length,
    });
  });
});

it("neither is for a login that does not keep these books, and nothing is recorded", async () => {
  const before = await db().$count(exportLog);
  const at = { institutionId: school.id, by: "day" as const, day: DAY };
  for (const user of [as("academic_coordinator", school), as("accountant", other), as("hr", school)]) {
    expect(await printSheet(user, at)).toBeNull();
    expect(await printTransactions(user, at)).toBeNull();
  }
  expect(await printSheet(ADMIN, { institutionId: "not an id", by: "day" })).toBeNull();
  expect(await db().$count(exportLog)).toBe(before);
});
