import "./setup";
import { and, desc, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BALANCES, EXPENSES, INCOME, NEEDS_ACTION, ON_ITS_WAY, OWED_BY, OWED_TO, PROFIT, RESULTS, RESULTS_WITH_VAT, SHEET, TRIAL_TOTAL, VAT, VAT_IN, WITH_VAT } from "@/lib/books/__tests__/golden"; // prettier-ignore
import type { ReportName } from "@/lib/books/reports";
import { move, type Place } from "@/lib/books/rules";
import { formChoices } from "@/lib/db/books/add";
import { accountsDashboard } from "@/lib/db/books/dashboard";
import { closedDays, reportOf } from "@/lib/db/books/reports";
import { db } from "@/lib/db/client";
import { bookAccount, bookEntry, exportLog, institution, salaryAdvance } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { entryInput, parseReportQuery } from "@/lib/validators/books";
import { addEntry } from "@/lib/workflows/books/entries";
import { postEntry } from "@/lib/workflows/books/post";
import { reverseEntry } from "@/lib/workflows/books/reverse";
import { ADMIN, cleanBooks, closeMonthOf, SUPER, testBooks, type TestBooks } from "./books";
import { DAY, fictionalMonth, GO_LIVE } from "./fictional-month";
import { cleanStaff, testStaff } from "./staff";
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
const days = (q: Record<string, string> = {}) => parseReportQuery(q, DAY, [{ goLive: GO_LIVE, yearMonth: 4 }]);
const aed = (fils: (number | null)[]) => fils.map((f) => f && f / 100);
const rows = async (report: Exclude<ReportName, "day-close-history">, about = of.slice(0, 1), q = days()) =>
  new Map((await reportOf(db(), report, about, q)).rows.map((r) => [r.label, aed(r.fils)]));

beforeAll(async () => {
  [school, other] = [await testBooks("FMS", null), await testBooks("FMO", null)];
  await fictionalMonth(ADMIN, school.id, other.id);
  const names = await db().select({ id: institution.id, name: institution.name }).from(institution);
  of = [school, other].map((b) => names.find((n) => n.id === b.id)!);
  // HR's part of the drawing's day (M18): an advance nobody has paid out
  const employmentId = await testStaff(school.id, { fullName: "Omar Example" });
  const advance = {
    employmentId,
    institutionId: school.id,
    fils: 800_00,
    months: 1,
    firstMonth: "2027-10-01",
    addedOn: DAY,
  };
  await withActor(SUPER, "test", (tx) => tx.insert(salaryAdvance).values(advance));
}, 180_000);
afterAll(async () => {
  await cleanStaff([school.id]);
  await cleanBooks([school.id, other.id]);
});

describe("the dashboard on 14 October 2027 (A1)", () => {
  const started = () => of.map((i) => ({ ...i, goLive: GO_LIVE, yearMonth: 4 }));
  const result = (r: { income: number; expenses: number; left: number }) => aed([r.income, r.expenses, r.left]);
  const kinds = (list: { label: string; fils: number }[]) => Object.fromEntries(list.map((o) => [o.label, o.fils / 100])); // prettier-ignore

  it("is the wireframe's, figure by figure", async () => {
    const d = await accountsDashboard(db(), started().slice(0, 1), DAY);
    const own = ([name, amount]: [string, number]) => [name === of[1].name ? "Raiz Global" : name, amount];
    expect(d.actions.map((a) => [a.tag, a.text.replace(/ \(.*\)$/, "")])).toEqual(NEEDS_ACTION);
    expect(d.money.map((m) => [m.name, m.fils / 100])).toEqual([
      ["Cash in hand", BALANCES["Cash in hand"]],
      ["Example Bank", BALANCES["Example Bank"]],
    ]);
    expect(d.waiting.map((w) => [w.name, w.fils / 100, w.days, w.late])).toEqual(ON_ITS_WAY);
    expect({ today: result(d.today), month: result(d.month), year: result(d.year) }).toEqual({ today: RESULTS_WITH_VAT.today, month: RESULTS_WITH_VAT.month, year: RESULTS_WITH_VAT.year }); // prettier-ignore
    expect(d.since).toBe(GO_LIVE);
    expect(d.vat).toEqual({ owed: 12_735_00, reclaim: 705_00 }); // to pay when filed: 12,030.00
    expect(d.months.map((m) => [m.month, m.income / 100, m.expenses / 100])).toEqual(RESULTS_WITH_VAT.months);
    const without = { income: true, expenses: true, left: true };
    const plain = await accountsDashboard(db(), started().slice(0, 1), DAY, without);
    expect([plain.today, plain.month, plain.year].map(result)).toEqual([RESULTS.today, RESULTS.month, RESULTS.year]);
    expect(plain.months.map((m) => [m.month, m.income / 100, m.expenses / 100])).toEqual(RESULTS.months);
    expect(Object.fromEntries(Object.entries(kinds(d.owedTo)).map(own))).toEqual(OWED_TO);
    expect(kinds(d.owedBy)).toEqual(OWED_BY);
  });

  it("counts each institution's year from its own first month (A11)", async () => {
    const [ours, theirs] = started();
    const year = async (...at: number[]) =>
      (await accountsDashboard(db(), [ours!, theirs!].slice(0, at.length).map((i, n) => ({ ...i, yearMonth: at[n]! })), DAY)).year; // prettier-ignore
    const [own, other] = [await year(4), (await year(4, 4)).income - (await year(4)).income];
    const october = await year(10); // only what counted since 1 October
    expect([own.income, october.income].map((f) => f / 100)).toEqual([RESULTS_WITH_VAT.year[0], RESULTS_WITH_VAT.month[0]]); // prettier-ignore
    expect((await year(10, 4)).income).toBe(october.income + other);
  });

  it("shows the super admin both, each line with its institution, without what they owe each other", async () => {
    const d = await accountsDashboard(db(), started(), DAY, { left: true });
    expect(new Set(d.actions.map((a) => a.institution))).toEqual(new Set(of.map((i) => i.name)));
    expect(d.money.reduce((t, m) => t + m.fils, 0) / 100).toBe(SHEET[0][1][3]);
    expect(d.year.left / 100).toBe(RESULTS.year[2]! + 20_000); // Raiz Global's fees: neither of its bills is paid
    expect(kinds(d.owedTo)).toEqual({ People: 1_000, Customers: 840, "Deposits paid": 12_000 });
  });
});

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

  it("profit and loss by month, including VAT and without it", async () => {
    const r = await rows("profit-and-loss");
    for (const [name, [a, b]] of Object.entries({ ...INCOME, ...EXPENSES })) {
      const [c, d] = VAT_IN[name] ?? [0, 0];
      expect(r.get(name)).toEqual([a + c, b + d, a + b + c + d]);
    }
    for (const [name, figures] of Object.entries(WITH_VAT)) expect(r.get(name)).toEqual(figures);
    const plain = await rows("profit-and-loss", undefined, days({ vat: "without" }));
    for (const [name, [a, b]] of Object.entries({ ...INCOME, ...EXPENSES }))
      expect(plain.get(name)).toEqual([a, b, a + b]);
    expect(plain.get("Profit")).toEqual(PROFIT);
    expect([...plain.keys()].filter((k) => k.startsWith("VAT"))).toEqual([]);
  });

  it("the expenses with their VAT tick on, and those with it off", async () => {
    const of = async (tick: string) => rows("profit-and-loss", undefined, days({ tick }));
    const [on, off] = [await of("with"), await of("no")];
    // a refund, the salaries and the bank's own fees have no tick
    const ticked = Object.keys(VAT_IN).filter((k) => !["Fees", "Others", "Refund"].includes(k));
    expect([...on.keys()].sort()).toEqual([...ticked, "Expenses", "VAT inside expenses"].sort());
    expect(on.get("VAT inside expenses")).toEqual([221, 84, 305]);
    expect([...off.keys()]).toContain("Rent");
    for (const k of ["Salary", "Refund", "POS & Nomod charges", "Income", "Profit"])
      expect([on.has(k), off.has(k)]).toEqual([false, false]);
    expect(off.get("VAT inside expenses")).toEqual([0, 0, 0]);
  });

  it("an adjustment entry over several categories has its VAT on a line of its own", async () => {
    const head = { institutionId: school.id, entryDate: DAY, what: "Two bills", note: "Example", createdBy: SUPER };
    const id = await withActor(SUPER, "test", (tx) =>
      postEntry(tx, { ...head, kind: "adjustment" }, [
        { at: { key: "refund" }, fils: 100_00 },
        { at: { key: "bank_charges" }, fils: 50_00 },
        { at: { key: "vat_reclaim" }, fils: 7_50 },
        { at: { key: "cash" }, fils: -157_50 },
      ]),
    );
    const own = "VAT on adjustment entries";
    const r = await rows("profit-and-loss");
    expect([r.get(own), r.get("Bank charges")]).toEqual([
      [0, 7.5, 7.5],
      [25, 50, 75],
    ]);
    expect(r.get("Expenses")![1]).toBe(WITH_VAT.Expenses[1] + 157.5);
    const input = { institutionId: school.id, entryId: id, reason: "Example" };
    expect(await reverseEntry(SUPER, input, DAY, true)).toEqual({ ok: true });
    expect((await rows("profit-and-loss")).has(own)).toBe(false);
  });

  it("the balance sheet of both, without the 1,050.00 they owe each other", async () => {
    expect([...(await rows("balance-sheet", of))]).toEqual(SHEET);
    const together = await rows("trial-balance", of);
    expect([...together.keys()].filter((k) => k.includes("the other institution"))).toEqual([]);
  });

  it("the VAT of each month, without what the books opened with", async () => {
    expect([...(await rows("vat-summary")).values()]).toEqual([...VAT, []]);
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
    const vat = async () => [...(await rows("vat-summary")).values()].slice(0, 3);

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

describe("September's VAT settled with the government (E2, E3, E5)", () => {
  // with the 1,500.00 the books opened with, they say 8,289.00
  const settle = async (form: "vat_paid" | "vat_refunded", amount: string, from?: string) => {
    const money = from ?? (await db().select().from(bookAccount).where(eq(bookAccount.institutionId, school.id))).find((a) => a.type === "bank")!.id; // prettier-ignore
    const input = entryInput.parse({ institutionId: school.id, form, date: DAY, month: { "2027-09": "on" }, amount, money }); // prettier-ignore
    expect(await addEntry(SUPER, input, DAY)).toEqual({ ok: true });
  };
  const back = async () => {
    const [last] = await db().select({ id: bookEntry.id }).from(bookEntry).where(eq(bookEntry.institutionId, school.id)).orderBy(desc(bookEntry.createdAt)).limit(1); // prettier-ignore
    const input = { institutionId: school.id, entryId: last!.id, reason: "Example" };
    expect(await reverseEntry(SUPER, input, DAY, false)).toEqual({ ok: true });
  };
  const settled = async () => (await reportOf(db(), "vat-summary", of.slice(0, 1), days())).rows.at(-1)!;
  const year = async (without?: { income: boolean; expenses: boolean; left: boolean }) => {
    const d = await accountsDashboard(db(), [{ ...of[0]!, goLive: GO_LIVE, yearMonth: 4 }], DAY, without);
    return { vat: d.vat, year: aed([d.year.income, d.year.expenses, d.year.left]) };
  };
  const PLAIN = { income: true, expenses: true, left: true };
  const [income, expenses, left] = RESULTS_WITH_VAT.year as [number, number, number];
  const [plainIncome, plainExpenses, plainLeft] = RESULTS.year as [number, number, number];

  it("a month is open, then closed and not settled yet", async () => {
    expect(await settled()).toEqual({ label: "Settled", fils: [], text: ["month open", "month open"] });
    await closeMonthOf(school, "2027-09");
    expect((await settled()).text).toEqual(["not yet", "month open"]);
  });

  it("a payment is an expense with the VAT in it, and only the difference without", async () => {
    await settle("vat_paid", "8,300.00");
    expect((await settled()).text).toEqual(["VAT paid 14 Oct 2027", "month open"]);
    expect([...(await rows("vat-summary")).values()].slice(0, 3)).toEqual(VAT); // the payment is not October's VAT
    const plus = await rows("profit-and-loss");
    expect(plus.get("VAT paid to the government")).toEqual([0, 8_300, 8_300]);
    expect(plus.has("VAT difference")).toBe(false);
    const [sep, oct, total] = WITH_VAT.Profit!;
    expect(plus.get("Profit")).toEqual([sep, oct - 8_300, total - 8_300]);
    const plain = await rows("profit-and-loss", undefined, days({ vat: "without" }));
    expect(plain.get("VAT difference")).toEqual([0, 11, 11]);
    expect(plain.has("VAT paid to the government")).toBe(false);
    // what is left to settle is October's alone
    const vat = { owed: 3_825_00, reclaim: 84_00 };
    expect(await year()).toEqual({ vat, year: [income, expenses + 8_300, left - 8_300] });
    expect((await year(PLAIN)).year).toEqual([plainIncome, plainExpenses + 11, plainLeft - 11]);
    const balances = await rows("trial-balance");
    expect([balances.get("VAT payable"), balances.get("VAT receivable")]).toEqual([
      [null, 3_825],
      [84, null],
    ]);
  });

  it("reversed, nothing is left of it and the month waits again", async () => {
    await back();
    expect((await settled()).text).toEqual(["not yet", "month open"]);
    expect((await rows("profit-and-loss")).get("Profit")).toEqual(WITH_VAT.Profit);
    expect(await year()).toEqual({ vat: { owed: 12_735_00, reclaim: 705_00 }, year: [income, expenses, left] });
  });

  it("a refund is income with the VAT in it, and only the difference without", async () => {
    await settle("vat_refunded", "100.00"); // the return came out the other way round
    expect((await settled()).text).toEqual(["VAT refund received 14 Oct 2027", "month open"]);
    expect((await rows("profit-and-loss")).get("VAT refund")).toEqual([0, 100, 100]);
    const plain = await rows("profit-and-loss", undefined, days({ vat: "without" }));
    expect(plain.get("VAT difference")).toEqual([0, -8_389, -8_389]);
    expect((await year()).year).toEqual([income + 100, expenses, left + 100]);
    await back();
  });

  it("paid out of the cash that was short, it is VAT all the same and the shortage is gone", async () => {
    const short = (await formChoices(db(), school.id)).money.find((m) => m.left === 20_00)!;
    await settle("vat_paid", "20.00", short.value);
    const plus = await rows("profit-and-loss");
    expect(plus.get("VAT paid to the government")).toEqual([0, 20, 20]);
    expect(plus.get("Cash over/short")).toEqual([20, -20, 0]);
    expect((await year()).year).toEqual([income, expenses, left]); // the shortage was counted already
    await back();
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
    expect(lines).toContain("Profit,74026.50,68775.00,142801.50");
    const [log] = await db().select().from(exportLog).where(eq(exportLog.what, "book_profit_and_loss")).orderBy(desc(exportLog.at)); // prettier-ignore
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
