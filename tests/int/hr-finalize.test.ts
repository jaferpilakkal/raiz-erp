import "./setup";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { monthToClose } from "@/lib/db/books/month";
import { owedItems } from "@/lib/db/books/owed";
import { db } from "@/lib/db/client";
import {
  advanceList,
  advancesToPay,
  draftOf,
  personSlips,
  salariesIn,
  salaryMonths,
  seenIn,
  sheetOf,
  slipsOf,
} from "@/lib/db/hr/salaries";
import { bookAccount, exportLog, salaryAdjustment, salaryAdvance, salaryLine, salaryRun } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { slipOf } from "@/lib/documents/slip";
import { openingInput } from "@/lib/validators/books";
import { bonusInput, finalizeInput, paidInput, payAdvanceInput } from "@/lib/validators/hr";
import { saveOpening } from "@/lib/workflows/books/setup";
import { exportSheet } from "@/lib/workflows/hr/export";
import { finalizeMonth, markPaid, payAdvance } from "@/lib/workflows/hr/finalize";
import { addAdjustments } from "@/lib/workflows/hr/salary";
import { balance, cleanBooks, close, entries, SUPER, testBooks, type TestBooks } from "./books";
import { code } from "./forms";
import { advance, leaveTaken, octoberEntries, octoberStaff, unpaid, type Staff } from "./october";
import { cleanStaff, testStaff } from "./staff";

// M18 task 7: Finalize, Paid and the advances the accountant pays out (H8, A6; remaining-portals §2.6, §3.6). The
// drawing's October 2027 at a school whose books started in September, after a September finalized before it.
const on = (day: string) => vi.setSystemTime(new Date(`${day}T08:00:00Z`));
let a: TestBooks;
let b: TestBooks;
let s: Staff;
let bank: string;
let october: string;
const advanceOf = {} as Record<"Ahmed" | "Omar" | "Salma", string>;

const payOut = (id: string, date: string, from: string | null = bank) =>
  payAdvance(SUPER, id, payAdvanceInput.parse({ date, ...(from && { from }) })).then(code);
const finalize = async (institutionId: string, month: string, seen?: string) =>
  finalizeMonth(SUPER, finalizeInput.parse({ institutionId, month, seen: seen ?? seenIn(await draftOf(institutionId, month)) })); // prettier-ignore
const paid = (runId: string, over: object = {}) =>
  markPaid(SUPER, runId, paidInput.parse({ paidOn: "2027-10-29", bankFrom: bank, handFrom: a.account.cash, ...over })).then(code); // prettier-ignore
const runOf = async (month: string) => (await salaryMonths(a.id, "2027-10-29")).runs.find((r) => r.month === month);
const aed = (rows: { line: { pay: number; net: number } }[]) =>
  [rows.reduce((n, r) => n + r.line.pay, 0), rows.reduce((n, r) => n + r.line.net, 0)].map((f) => f / 100);
const salariesOf = async (day: string) => (await monthToClose(db(), a.id, "2027-09-01", day)).salaries;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-09-10T08:00:00Z") });
  [a, b] = [await testBooks("HFA", "2027-09-01"), await testBooks("HFB", null)];
  [{ id: bank }] = await withActor(SUPER, "test", (tx) =>
    tx
      .insert(bookAccount)
      .values({ institutionId: a.id, type: "bank", name: "Example Bank" })
      .returning({ id: bookAccount.id }),
  );
  s = await octoberStaff(a.id);
});
afterAll(async () => {
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
  vi.useRealTimers();
});

describe("September, the month before", () => {
  it("an advance is paid out once, by the accountant, and the person owes it from then", async () => {
    advanceOf.Ahmed = await advance(a.id, s.Ahmed, "1000", 2, "2027-09");
    expect(await advancesToPay(db(), a.id)).toMatchObject([{ who: "Ahmed Example", fils: 1000_00, months: 2 }]);
    expect(code(await finalize(a.id, "2027-09"))).toBe("advance_waiting");
    expect(await payOut(advanceOf.Ahmed, "2027-09-11")).toBe("future");
    expect(await payOut(advanceOf.Ahmed, "2027-09-10", b.account.cash)).toBe("account"); // another school's cash
    expect(await payOut(advanceOf.Ahmed, "2027-09-10")).toBe("ok");
    expect(await payOut(advanceOf.Ahmed, "2027-09-10")).toBe("paid");
    expect((await entries(a.id)).at(-1)).toMatchObject({ kind: "advance", lines: { people_owe: 1000, "Example Bank": -1000 } }); // prettier-ignore
    expect(await owedItems(db(), a.id, "owed_to")).toMatchObject([{ who: "Ahmed Example", fils: 1000_00 }]);
    expect(await advancesToPay(db(), a.id)).toEqual([]);
  });

  it("finalized, its first part comes off, and the month can be closed", async () => {
    on("2027-09-29");
    expect(await salariesOf("2027-10-01")).toBe("open");
    expect(code(await finalize(a.id, "2027-09"))).toBe("ok");
    expect(aed(await sheetOf((await runOf("2027-09"))!.id))).toEqual([58_000, 57_500]);
    expect(await salariesOf("2027-10-01")).toBe("done");
    expect(code(await finalize(a.id, "2027-09"))).toBe("finalized");
    expect(code(await finalize(a.id, "2027-11"))).toBe("finalized"); // only October is open now
    expect(code(await finalize(a.id, "2027-10"))).toBe("future");
  });
});

describe("October 2027 (H8)", () => {
  it("waits for Omar's advance, not for one that starts in November", async () => {
    on("2027-10-25");
    await leaveTaken(a.id, s.Yusuf, "2027-09-30", { length: "half" }, unpaid("basic")); // told late: an arrear now
    advanceOf.Omar = await octoberEntries(a.id, s);
    advanceOf.Salma = await advance(a.id, s.Salma, "1200", 3, "2027-11");
    expect(await finalize(a.id, "2027-10")).toMatchObject({
      error: { code: "advance_waiting", message: expect.stringContaining("Omar Example, 800.00") },
    });
    expect(await payOut(advanceOf.Omar, "2027-10-14")).toBe("ok");
  });

  it("is what the sheet showed, or nothing is fixed; two presses make one month", async () => {
    const rows = await draftOf(a.id, "2027-10");
    expect(aed(rows)).toEqual([56_613.34, 55_313.34]);
    expect(code(await finalize(a.id, "2027-10", "12-1-1"))).toBe("stale");
    // 100 moved from one person to another: the totals are the same, the month is not
    const moved = rows.map((r, i) => ({ ...r, line: { ...r.line, net: r.line.net + (i === 0 ? -100_00 : i === 1 ? 100_00 : 0) } })); // prettier-ignore
    expect(aed(moved)).toEqual(aed(rows));
    expect(code(await finalize(a.id, "2027-10", seenIn(moved)))).toBe("stale");
    const pressed = await Promise.all([1, 2].map(() => finalize(a.id, "2027-10", seenIn(rows))));
    expect(pressed.map(code).sort()).toEqual(["finalized", "ok"]);
    const run = (await runOf("2027-10"))!;
    october = run.id;
    expect(run).toMatchObject({ finalizedOn: "2027-10-25", paidOn: null, inBooks: true });
    expect(await sheetOf(october)).toMatchObject(
      rows.map((r) => ({ id: r.id, name: r.name, byHand: r.byHand, line: { pay: r.line.pay, net: r.line.net } })),
    );
    expect((await salaryMonths(a.id, "2027-10-25")).drafts).toEqual(["2027-11"]);
  });

  it("is in the books as an expense, with each advance taken back (§2.6)", async () => {
    expect((await entries(a.id)).at(-1)).toMatchObject({
      kind: "salary",
      day: "2027-10-25",
      lines: { salary: 56_613.34, people_owe: -1300, salaries_to_pay: -55_313.34 },
    });
    expect(await balance(a, "people_owe")).toBe(0);
    const back = (await advanceList(a.id, "recovered")).map((x) => [x.id, x.taken]);
    expect(Object.fromEntries(back)).toEqual({ [advanceOf.Ahmed]: 1000_00, [advanceOf.Omar]: 800_00 });
    expect((await advanceList(a.id, "open")).map((x) => x.id)).toEqual([advanceOf.Salma]);
  });

  it("gives everybody a slip, fixed as it was", async () => {
    const { institutionId, slips } = (await slipsOf(october))!;
    expect([institutionId, slips.length]).toEqual([a.id, 12]);
    const [mine] = await personSlips(s.Omar);
    expect(mine).toMatchObject({ month: "2027-10", net: 4200_00, paidOn: null });
    const [slip] = (await slipsOf(mine.lineId))!.slips;
    const p = slipOf(slip);
    expect(p).toMatchObject({ gross: "5,000.00", net: "4,200.00", words: "Four thousand two hundred dirhams only" });
    expect(p.left).toContainEqual(["Pay period", "Oct 2027"]);
    expect(p.left).toContainEqual(["Worked days", "30"]);
    expect(p.right.map(([k]) => k)).toEqual(["Employee name", "Designation", "Department"]);
    expect(p.deductions).toEqual([{ label: "Advance repayment", note: "advance of 14 Oct 2027", value: "800.00" }]);
    expect(await slipsOf(crypto.randomUUID())).toBeNull();
  });

  it("is a file for whoever has the sheet, on record; a draft never is", async () => {
    const of = { id: a.id, name: "Example" };
    const csv = (await exportSheet(SUPER, of, "2027-10", "csv"))!.toString("utf8");
    expect(csv).toContain("Khadija Example");
    expect(csv).toContain("55313.34");
    expect(csv).toMatch(/Bank,IBAN/); // HR pays from it until the bank's file (M18 plan)
    expect(csv).toMatch(/AE\d{21}/);
    expect(await exportSheet(SUPER, of, "2027-11", "csv")).toBeNull();
    const logged = await db().select().from(exportLog).where(eq(exportLog.what, "salaries"));
    expect(logged.some((l) => (l.filters as { institutionId: string }).institutionId === a.id)).toBe(true);
  });

  it("no salary and no advance is paid on a day the accountant has closed", async () => {
    on("2027-10-29");
    await close(a, "2027-10-28");
    const said = { ok: false, error: { code: "day_closed", message: "28 Oct 2027 is closed" } };
    const salma = payAdvanceInput.parse({ date: "2027-10-28", from: bank });
    expect(await payAdvance(SUPER, advanceOf.Salma, salma)).toEqual(said);
    const october28 = paidInput.parse({ paidOn: "2027-10-28", bankFrom: bank, handFrom: a.account.cash });
    expect(await markPaid(SUPER, october, october28)).toEqual(said);
  });

  it("marked Paid, the money leaves the accounts chosen, once", async () => {
    expect(await paid(october, { paidOn: "2027-10-24" })).toBe("before");
    expect(await paid(october, { paidOn: "2027-10-30" })).toBe("future");
    expect(await paid(october, { bankFrom: a.account.cash })).toBe("account"); // the bank's file leaves from a bank
    expect(await paid(october)).toBe("ok");
    expect((await entries(a.id)).at(-1)).toMatchObject({
      kind: "salary_paid",
      day: "2027-10-29",
      lines: { salaries_to_pay: 55_313.34, "Example Bank": -53_680.01, cash: -1633.33 },
    });
    expect(await paid(october)).toBe("salary_paid_pkey");
    expect((await runOf("2027-10"))?.paidOn).toBe("2027-10-29");
    expect(await paid(crypto.randomUUID())).toBe("not_found");
  });

  it("waits in Accounts for the last salary of whoever left in the month", async () => {
    expect(await salariesIn(db(), a.id, "2027-10", "2027-10-31")).toBe("open"); // Ibrahim left on 15 October (H5)
    expect(await salariesIn(db(), a.id, "2027-08", "2027-10-31")).toBe("none"); // before HR's first month
    expect(await salariesIn(db(), b.id, "2027-10", "2027-10-31")).toBe("none"); // nobody works there
  });
});

describe("a school whose Accounts starts later", () => {
  it("an advance paid before that is on the opening list by itself, and taken back from it (DR-65)", async () => {
    const dana = await testStaff(b.id, { fullName: "Dana Example", joinedOn: "2027-01-01" }, [3000, 1000]);
    const id = await advance(b.id, dana, "600", 2, "2027-10");
    expect(await payOut(id, "2027-10-20", null)).toBe("ok"); // no account: the books do not know it
    expect(await db().select().from(salaryAdvance).where(eq(salaryAdvance.id, id))).toMatchObject([{ paidOn: "2027-10-20", itemId: null }]); // prettier-ignore
    expect(code(await saveOpening(SUPER, openingInput.parse({ institutionId: b.id, goLive: "2027-10-28" }), "2027-10-29"))).toBe("ok"); // prettier-ignore
    expect(await entries(b.id)).toMatchObject([{ kind: "opening", lines: { people_owe: 600, opening: -600 } }]);
    // September is open too until the first Finalize, and would close with October: what is added to it is paid first
    const bonus = bonusInput.parse({ institutionId: b.id, month: "2027-09", what: "Eid", who: { [dana]: { ok: "on", amount: "100" } } }); // prettier-ignore
    expect(code(await addAdjustments(SUPER, bonus))).toBe("ok");
    expect(code(await finalize(b.id, "2027-10"))).toBe("order");
    await db().delete(salaryAdjustment).where(eq(salaryAdjustment.employmentId, dana));
    expect(code(await finalize(b.id, "2027-10"))).toBe("ok");
    expect((await entries(b.id)).at(-1)).toMatchObject({ lines: { salary: 4000, people_owe: -300, salaries_to_pay: -3700 } }); // prettier-ignore
    expect(await owedItems(db(), b.id, "owed_to")).toMatchObject([{ who: "Dana Example", fils: 300_00 }]);
    expect((await advanceList(b.id, "open"))[0]).toMatchObject({ id, owed: 300_00 });
  });
});

it("a finalized month has one run, and its lines are its own", async () => {
  const runs = await db().select().from(salaryRun).where(eq(salaryRun.institutionId, a.id));
  const lines = await db().select().from(salaryLine).where(inArray(salaryLine.runId, runs.map((r) => r.id))); // prettier-ignore
  expect([runs.length, lines.length]).toEqual([2, 24]);
});
