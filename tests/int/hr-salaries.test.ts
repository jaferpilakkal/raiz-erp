import "./setup";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { advanceList, draftOf, salaryMonths } from "@/lib/db/hr/salaries";
import { monthClose, salaryAdjustment, salaryAdvance, salaryLine, salaryRun, staffEmployment, staffSalary } from "@/lib/db/schema"; // prettier-ignore
import { withActor } from "@/lib/db/with-actor";
import { below85, type Column } from "@/lib/payroll";
import { advanceInput, arrearInput, bonusInput, deductionInput, type AddStaffInput } from "@/lib/validators/hr";
import { addAdjustments, addAdvance, removeAdjustment, removeAdvance } from "@/lib/workflows/hr/salary";
import { addStaff } from "@/lib/workflows/hr/staff";
import { cleanBooks, SUPER, testBooks, type TestBooks } from "./books";
import { code } from "./forms";
import { advance, octoberEntries, octoberStaff, type Staff } from "./october";
import { cleanStaff, staffValues, testStaff } from "./staff";

// M18 task 6: the month's draft and the advances (H7, H9; remaining-portals §3.6).
let a: TestBooks;
let b: TestBooks;
let c: TestBooks; // Accounts has started there
let s: Staff;
let omars: string;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-10-25T08:00:00Z") });
  [a, b, c] = [await testBooks("HSA", null), await testBooks("HSB", null), await testBooks("HSC", "2027-07-01")];
  s = await octoberStaff(a.id);
  omars = await octoberEntries(a.id, s);
});
afterAll(async () => {
  await cleanStaff([a.id, b.id, c.id]);
  await cleanBooks([a.id, b.id, c.id]);
  vi.useRealTimers();
});

const october = () => draftOf(a.id, "2027-10");
const line = async (who: keyof Staff) => (await october()).find((r) => r.id === s[who])!.line;
const month = { month: "2027-10" };
const sums = (rows: Awaited<ReturnType<typeof october>>) =>
  Object.fromEntries(
    (["basic", "allowances", "leave", "bonus", "deduction", "arrears", "pay", "advance", "net"] as const).map((k) => [
      k,
      rows.reduce((n, r) => n + r.line[k as Column | "pay" | "net"], 0) / 100,
    ]),
  );

describe("the draft of October 2027 (H7)", () => {
  it("fills itself from salaries, leave and what HR added", async () => {
    const rows = await october();
    expect(rows).toHaveLength(12); // Ibrahim's last salary is worked out on its own
    // the drawing's totals without September's: Yusuf's half day and the first part of Ahmed's advance (task 7)
    expect(sums(rows)).toEqual({
      basic: 38426.67,
      allowances: 17706.66,
      leave: -316.66,
      bonus: 900,
      deduction: -50,
      arrears: 0,
      pay: 56666.67,
      advance: -800,
      net: 55866.67,
    });
    expect((await line("Khadija")).items.map((i) => [i.what, i.how, i.fils])).toEqual([
      ["Basic salary", "2,200 ÷ 30 × 14 days", 1026_67],
      ["Housing", undefined, 606_66],
    ]);
  });

  it("shows what stops Finalize, what nobody verified, and who receives less than 85%", async () => {
    const rows = await october();
    const names = (of: typeof rows) => of.map((r) => r.name);
    expect(names(rows.filter((r) => r.waiting.length))).toEqual(["Omar Example"]);
    expect(names(rows.filter((r) => r.unverified.length))).toEqual(["Noor Example"]);
    expect(names(rows.filter((r) => below85(r.line)))).toEqual(["Omar Example"]);
  });

  it("two months are open until one is finalized, then only the next", async () => {
    expect((await salaryMonths(a.id, "2027-10-25")).drafts).toEqual(["2027-10", "2027-09"]);
    expect((await salaryMonths(a.id, "2028-01-02")).drafts).toEqual(["2028-01", "2027-12"]);
  });
});

describe("what HR adds (H7)", () => {
  it("a bonus for everyone ticked, with one amount changed, and it can be taken off again", async () => {
    const before = sums(await october());
    const who = { [s.Rana]: { ok: "on", amount: "100" }, [s.Lina]: { ok: "on", amount: "53.33" }, [s.Hana]: { amount: "100" } }; // prettier-ignore
    expect(code(await addAdjustments(SUPER, bonusInput.parse({ institutionId: a.id, ...month, what: "Eid", who })))).toBe("ok"); // prettier-ignore
    expect([(await line("Rana")).bonus, (await line("Lina")).bonus, (await line("Hana")).bonus]).toEqual([100_00, 53_33, 0]); // prettier-ignore
    const own = await db()
      .select()
      .from(salaryAdjustment)
      .where(inArray(salaryAdjustment.employmentId, [s.Rana, s.Lina]));
    expect(own.every((r) => r.enteredBy === SUPER && r.month === "2027-10-01")).toBe(true);
    for (const r of own) expect(code(await removeAdjustment(SUPER, r.id))).toBe("ok");
    expect(code(await removeAdjustment(SUPER, own[0].id))).toBe("not_found");
    expect(sums(await october())).toEqual(before);
  });

  it("an arrear is plus or minus, and only in an open month of somebody who works here then", async () => {
    const arrear = (over: object) =>
      addAdjustments(
        SUPER,
        arrearInput.parse({ institutionId: a.id, ...month, employmentId: s.Omar, sign: "minus", amount: "100", what: "September's bonus was 100 too high", ...over }), // prettier-ignore
      );
    expect(code(await arrear({}))).toBe("ok");
    expect((await line("Omar")).arrears).toBe(-100_00);
    expect(code(await arrear({ sign: "plus" }))).toBe("ok");
    expect((await line("Omar")).arrears).toBe(0);
    expect(code(await arrear({ month: "2027-11" }))).toBe("finalized");
    expect(code(await arrear({ month: "2027-09", employmentId: s.Khadija }))).toBe("not_employed");
    expect(code(await arrear({ employmentId: s.Ibrahim }))).toBe("ok"); // in the month he left: on his last salary
    expect(code(await arrear({ institutionId: b.id }))).toBe("not_found"); // the other school's HR
    await db().delete(salaryAdjustment).where(eq(salaryAdjustment.kind, "arrear"));
  });

  it("an amount is dirhams with at most two decimals, and never nothing", () => {
    const deduct = (amount: string) =>
      deductionInput.safeParse({ institutionId: a.id, ...month, employmentId: s.Omar, amount, what: "Lost card" })
        .success;
    expect(["50", "1,000.50", "0", "", "-5", "1.234", "9999999"].map(deduct)).toEqual([true, true, false, false, false, false, false]); // prettier-ignore
  });
});

describe("advances (H9)", () => {
  it("nobody owes one before it is paid out; it is removed only until then", async () => {
    const id = await advance(a.id, s.Salma, "1200", 3, "2027-11");
    const open = await advanceList(a.id, "open");
    expect(open.find((x) => x.id === id)).toMatchObject({ name: "Salma Example", fils: 1200_00, months: 3, first: "2027-11", paidOn: null }); // prettier-ignore
    expect((await line("Salma")).advance).toBe(0); // not before November
    expect(code(await removeAdvance(SUPER, id))).toBe("ok");
    await withActor(SUPER, "test", (tx) =>
      tx.update(salaryAdvance).set({ paidOn: "2027-10-25" }).where(eq(salaryAdvance.id, omars)),
    );
    expect(code(await removeAdvance(SUPER, omars))).toBe("salary_advance_fixed");
    expect((await october()).some((r) => r.waiting.length)).toBe(false);
    expect((await advanceList(a.id, "open")).find((x) => x.id === omars)?.owed).toBe(800_00);
  });

  it("starts in a month that is still open, for somebody who works here", async () => {
    const add = (over: object) =>
      addAdvance(SUPER, advanceInput.parse({ institutionId: a.id, employmentId: s.Rana, amount: "500", months: "2", first: "2027-10", ...over })); // prettier-ignore
    expect(code(await add({ first: "2027-08" }))).toBe("finalized");
    expect(code(await add({ employmentId: s.Ibrahim }))).toBe("left");
    expect(code(await add({ institutionId: b.id }))).toBe("not_found");
  });
});

describe("a finalized month never changes (the database's own rules)", () => {
  let person: string;
  beforeAll(async () => {
    person = await testStaff(b.id, { fullName: "Dana Example", joinedOn: "2027-01-01" }, [3000, 1000]);
    await withActor(SUPER, "test", async (tx) => {
      const [run] = await tx
        .insert(salaryRun)
        .values({ institutionId: b.id, kind: "month", month: "2027-09-01", finalizedOn: "2027-09-30" })
        .returning();
      await tx.insert(salaryLine).values({
        runId: run.id, institutionId: b.id, month: "2027-09-01", employmentId: person, basic: 3000_00, allowances: 1000_00, leave: 0, bonus: 0,
        deduction: 0, arrears: 0, advance: 0, pay: 4000_00, net: 4000_00, carried: 0, byHand: true, snapshot: {},
      }); // prettier-ignore
    });
  });
  const raises = (work: Promise<unknown>) =>
    work.then(
      () => "nothing",
      (e: { cause?: Error; message: string }) => e.cause?.message ?? e.message,
    );
  const write = (fn: Parameters<typeof withActor>[2]) => raises(withActor(SUPER, "test", fn));

  it("no line, run, adjustment or salary of it is written again", async () => {
    const of = eq(salaryLine.employmentId, person);
    expect(await write((tx) => tx.update(salaryLine).set({ bonus: 1 }).where(of))).toContain("rows are kept");
    expect(await write((tx) => tx.delete(salaryLine).where(of))).toContain("rows are kept");
    expect(await write((tx) => tx.delete(salaryRun).where(eq(salaryRun.institutionId, b.id)))).toContain(
      "rows are kept",
    );
    const bonus = { employmentId: person, kind: "bonus" as const, fils: 100, what: "Late" };
    expect(await write((tx) => tx.insert(salaryAdjustment).values({ ...bonus, month: "2027-09-01" }))).toBe("salary_month_finalized"); // prettier-ignore
    const pay = and(eq(staffSalary.employmentId, person), eq(staffSalary.fromMonth, "2027-01-01"));
    expect(await write((tx) => tx.update(staffSalary).set({ basic: 1 }).where(pay))).toBe("salary_month_finalized");
    expect(await write((tx) => tx.insert(staffSalary).values({ employmentId: person, fromMonth: "2027-09-01", basic: 1 }))).toBe("salary_month_finalized"); // prettier-ignore
    expect(await write((tx) => tx.insert(staffSalary).values({ employmentId: person, fromMonth: "2027-10-01", basic: 3500 }))).toBe("nothing"); // prettier-ignore
  });

  it("only the next month is open, and nobody has two salaries in one month", async () => {
    expect((await salaryMonths(b.id, "2027-10-25")).drafts).toEqual(["2027-10"]);
    const [october] = await draftOf(b.id, "2027-10");
    expect(october.line).toMatchObject({ basic: 3500_00, allowances: 0, arrears: 4000_00 }); // September has no parts here
    expect(
      await write(
        (tx) =>
        tx.insert(salaryRun).values({ institutionId: b.id, kind: "month", month: "2027-09-01", finalizedOn: "2027-09-30" }), // prettier-ignore
      ),
    ).toContain("salary_run_month");
  });

  it("a month that is over with nobody in it is passed over, so whoever joins later can be paid", async () => {
    await withActor(SUPER, "test", (tx) =>
      tx
        .update(staffEmployment)
        .set({ lastDay: "2027-10-15", leavingReason: "resigned" })
        .where(eq(staffEmployment.id, person)),
    );
    expect((await salaryMonths(b.id, "2027-10-25")).drafts).toEqual(["2027-10"]); // somebody may still join
    expect((await salaryMonths(b.id, "2027-12-10")).drafts).toEqual(["2027-12"]);
    await testStaff(b.id, { fullName: "Huda Example", joinedOn: "2027-11-08" });
    expect((await salaryMonths(b.id, "2027-12-10")).drafts).toEqual(["2027-11"]);
  });
});

it("nobody starts in a month Accounts has closed, where nobody was paid since (DR-35)", async () => {
  const starts = async (joinedOn: string) => {
    const values = await staffValues(c.id, { joinedOn });
    const salary = { basic: 2200, allowance: {}, newAllowance: null, newAllowanceAmount: null };
    const person = { ...values, email: null, contractType: null, probationEnds: null, contractEnds: null, ministryNo: null }; // prettier-ignore
    return code(await addStaff(SUPER, { ...person, ...salary, doc: {}, emiratesId: null, expiresOn: {} } as AddStaffInput, null)); // prettier-ignore
  };
  expect(await starts("2027-09-15")).toBe("ok"); // before HR has finalized anything, every month is open
  await withActor(SUPER, "test", async (tx) => {
    const run = { institutionId: c.id, kind: "month" as const, finalizedBy: SUPER };
    await tx.insert(salaryRun).values({ ...run, month: "2027-08-01", finalizedOn: "2027-08-30" });
    await tx.insert(monthClose).values({ institutionId: c.id, month: "2027-09-01", closedBy: SUPER });
  });
  expect(await starts("2027-09-15")).toBe("month_closed");
  expect(await starts("2027-10-01")).toBe("ok");
  // August is finalized, but somebody in it from then on is in the closed September too (Codex on #296)
  expect(await starts("2027-08-10")).toBe("month_closed");
  await withActor(SUPER, "test", (tx) =>
    tx.insert(salaryRun).values({ institutionId: c.id, kind: "month", finalizedBy: SUPER, month: "2027-10-01", finalizedOn: "2027-10-29" }),
  ); // prettier-ignore
  expect(await starts("2027-08-10")).toBe("ok"); // October is finalized since: theirs comes as an arrear
});
