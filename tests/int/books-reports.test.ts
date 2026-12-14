import "./setup";
import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BALANCES, EXPENSES, INCOME, PROFIT, SHEET, TRIAL_TOTAL, VAT } from "@/lib/books/__tests__/golden";
import type { ReportName } from "@/lib/books/reports";
import { move, type Place } from "@/lib/books/rules";
import { closedDays, reportOf } from "@/lib/db/books/reports";
import { db } from "@/lib/db/client";
import { bookAccount, exportLog, institution } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { parseReportQuery } from "@/lib/validators/books";
import { postEntry } from "@/lib/workflows/books/post";
import { reverseEntry } from "@/lib/workflows/books/reverse";
import { ADMIN, cleanBooks, SUPER, testBooks, type TestBooks } from "./books";
import { DAY, fictionalMonth, GO_LIVE } from "./fictional-month";
import { authUserFor } from "./users";

// M17 task 13, Reports (A9): the wireframe's two months through the real workflows, and each figure it prints. This is
// the trial balance of CI (plan M17, decision 15).
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("@/lib/db/applications", async (real) => ({
  ...(await real<typeof import("@/lib/db/applications")>()),
  today: () => "2027-10-14",
}));
const { GET } = await import("@/app/api/books/[list]/export/route");

let school: TestBooks;
let other: TestBooks;
let of: { id: string; name: string }[];
const days = (q: Record<string, string> = {}) => parseReportQuery(q, DAY, GO_LIVE);
const aed = (fils: (number | null)[]) => fils.map((f) => f && f / 100);
const rows = async (report: Exclude<ReportName, "day-close-history">, about = of.slice(0, 1), q = days()) =>
  new Map((await reportOf(db(), report, about, q)).rows.map((r) => [r.label, aed(r.fils)]));

beforeAll(async () => {
  [school, other] = [await testBooks("FMS", null), await testBooks("FMO", null)];
  await fictionalMonth(ADMIN, school.id, other.id);
  const names = await db().select({ id: institution.id, name: institution.name }).from(institution);
  of = [school, other].map((b) => names.find((n) => n.id === b.id)!);
}, 180_000);
afterAll(() => cleanBooks([school.id, other.id]));

describe("the wireframe's September and October 2027 (A9)", () => {
  it("both sides of the trial balance are 337,551.00, account by account", async () => {
    const r = await rows("trial-balance");
    expect(r.get("Total")).toEqual([TRIAL_TOTAL, TRIAL_TOTAL]);
    const counts = (o: Record<string, [number, number]>, sign: number) =>
      Object.entries(o).map(([name, [a, b]]): [string, number] => [name, sign * (a + b)]);
    const all = [...Object.entries(BALANCES), ...counts(INCOME, -1), ...counts(EXPENSES, 1)];
    const sides = Object.fromEntries([...r].filter(([name]) => name !== "Total"));
    expect(sides).toEqual(Object.fromEntries(all.map(([name, n]) => [name, n > 0 ? [n, null] : [null, -n]])));
  });

  it("profit and loss by month", async () => {
    const r = await rows("profit-and-loss");
    for (const [name, [a, b]] of Object.entries({ ...INCOME, ...EXPENSES })) expect(r.get(name)).toEqual([a, b, a + b]);
    expect(r.get("Profit")).toEqual(PROFIT);
  });

  it("the balance sheet of both, without the 1,050.00 they owe each other", async () => {
    expect([...(await rows("balance-sheet", of))]).toEqual(SHEET);
    const together = await rows("trial-balance", of);
    expect([...together.keys()].filter((k) => k.includes("the other institution"))).toEqual([]);
  });

  it("the VAT of each month, without what the books opened with", async () => {
    expect([...(await rows("vat-summary")).values()]).toEqual(VAT);
  });

  it("the day closes, with the one that was short", async () => {
    const closed = await closedDays(db(), of.slice(0, 1), days());
    expect(closed).toHaveLength(42);
    expect(closed[0]).toMatchObject({ day: "2027-10-12", differences: [] });
    expect(closed.filter((d) => d.differences.length)).toMatchObject([
      { day: "2027-09-21", differences: [{ box: "Cash in hand", fils: -20_00, reason: "Not found after two counts" }] },
    ]);
  });

  it("the profit is kept from 1 April on", async () => {
    const r = await rows("trial-balance", undefined, { ...days(), on: "2028-04-01" });
    expect(r.get("Profit kept from earlier years")).toEqual([null, PROFIT[2]]);
    expect(r.has("Fees")).toBe(false);
  });

  it("VAT paid to the government leaves the month's VAT as it is, a correction of the VAT itself does not", async () => {
    const [{ id: bank }] = await db()
      .select({ id: bookAccount.id })
      .from(bookAccount)
      .where(and(eq(bookAccount.institutionId, school.id), eq(bookAccount.type, "bank")));
    const head = { institutionId: school.id, entryDate: DAY, what: "VAT", note: "Example", createdBy: SUPER };
    const adjust = (from: Place, fils: number) =>
      withActor(SUPER, "test", (tx) =>
        postEntry(tx, { ...head, kind: "adjustment" }, move(from, { key: "vat_owed" }, fils)),
      );
    const reverse = async (entryId: string) => {
      const input = { institutionId: school.id, entryId, reason: "Example" };
      expect(await reverseEntry(SUPER, input, DAY, true)).toEqual({ ok: true });
    };
    const vat = async () => [...(await rows("vat-summary")).values()];

    const paid = await adjust({ account: bank }, 1_000_00);
    expect(await vat()).toEqual(VAT);
    await reverse(paid);
    expect(await vat()).toEqual(VAT);
    const corrected = await adjust({ key: "others" }, 100_00);
    expect(await vat()).toEqual([[7_010, 3_725], VAT[1], [6_789, 3_641]]);
    await reverse(corrected);
    expect(await vat()).toEqual(VAT);
  });
});

describe("a report's export", () => {
  const get = async (report: string, q: Record<string, string>) =>
    GET(new NextRequest(`http://localhost/api/books/${report}/export?${new URLSearchParams(q)}`), {
      params: Promise.resolve({ list: report }),
    });

  it("has the screen's rows, and is in the export log", async () => {
    session.user = authUserFor(SUPER, "accountant", school.id);
    const r = await get("profit-and-loss", { institution: school.id, format: "csv" });
    expect(r.headers.get("content-disposition")).toContain("profit-and-loss.csv");
    const lines = (await r.text()).split(/\r?\n/);
    expect(lines[0]).toContain("Sep 2027,1 to 14 Oct 2027,Total");
    expect(lines).toContain("Profit,67237.50,65034.00,132271.50");
    const [log] = await db().select().from(exportLog).where(eq(exportLog.what, "book_profit_and_loss"));
    expect(log.filters).toEqual({ from: GO_LIVE, to: DAY, institutionId: school.id, format: "csv" });
    expect((await get("day-close-history", { institution: school.id })).status).toBe(200);
  });

  it("of all institutions together is the super admin's alone", async () => {
    expect((await get("balance-sheet", { institution: "all" })).status).toBe(403);
    session.user = { ...ADMIN, fullName: "Test", email: null };
    const r = await get("balance-sheet", { institution: "all", on: DAY });
    expect(r.status).toBe(200);
    expect(await r.text()).toContain("Owed to each other");
    expect((await get("entries", { institution: "all" })).status).toBe(403);
  });
});
