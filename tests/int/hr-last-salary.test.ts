import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { stamp } from "@/lib/books/seen";
import { db } from "@/lib/db/client";
import { advancesOf, draftOf, lastSalaryOf, leaversOf, personSlips, salariesIn, seenIn, sheetOf } from "@/lib/db/hr/salaries"; // prettier-ignore
import { salariesOf, sectionOf, staffRecord } from "@/lib/db/hr/staff";
import { bookAccount, salaryAdjustment } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import {
  bonusInput,
  comeBackInput,
  finalizeInput,
  leavingInput,
  paidInput,
  payAdvanceInput,
} from "@/lib/validators/hr";
import { finalizeLast, finalizeMonth, markPaid, payAdvance } from "@/lib/workflows/hr/finalize";
import { makeActiveAgain, removeStaff, takeBackLeaving } from "@/lib/workflows/hr/leaving";
import { addAdjustments, removeAdjustment } from "@/lib/workflows/hr/salary";
import { saveSalary, saveStaffSection } from "@/lib/workflows/hr/staff";
import { cleanBooks, entries, SUPER, testBooks, type TestBooks } from "./books";
import { code } from "./forms";
import { advance, leaveTaken, unpaid } from "./october";
import { cleanStaff, listItem, testStaff } from "./staff";

// M18 task 8: the last salary (H5): Ibrahim left on 15 October 2027, due by 29 October, 1,676.67.
const on = (day: string) => vi.setSystemTime(new Date(`${day}T08:00:00Z`));
let a: TestBooks;
let b: TestBooks;
let bank: string;
const who = {} as Record<"Ibrahim" | "Rana" | "Lina" | "Noor", string>;

const member = async (id: string) => (await staffRecord(id))!.member;
const last = async (id: string, day: string) => lastSalaryOf(await member(id), day);
const draft = async (id: string, month = "2027-10") => (await draftOf(a.id, month, { only: id }))[0];
const finalize = async (id: string, month = "2027-10") =>
  finalizeLast(SUPER, id, { seen: seenIn([await draft(id, month)]) }).then(code);
const month = async (m: string) =>
  finalizeMonth(SUPER, finalizeInput.parse({ institutionId: a.id, month: m, seen: seenIn(await draftOf(a.id, m)) })).then(code); // prettier-ignore
const leaves = (id: string, lastDay: string) =>
  removeStaff(SUPER, id, leavingInput.parse({ lastDay, reason: "resigned" })).then(code);
const bonus = (id: string, m = "2027-10") =>
  addAdjustments(SUPER, bonusInput.parse({ institutionId: a.id, month: m, what: "Thank you", who: { [id]: { ok: "on", amount: "100" } } })).then(code); // prettier-ignore

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-09-29T08:00:00Z") });
  [a, b] = [await testBooks("HLA", "2027-09-01"), await testBooks("HLB", null)];
  [{ id: bank }] = await withActor(SUPER, "test", (tx) =>
    tx
      .insert(bookAccount)
      .values({ institutionId: a.id, type: "bank", name: "Example Bank" })
      .returning({ id: bookAccount.id }),
  );
  for (const [i, name] of (["Ibrahim", "Rana", "Lina", "Noor"] as const).entries())
    who[name] = await testStaff(a.id, { fullName: `${name} Example`, ministryNo: `1234567890000${i}` }, [2200, 1300]); // prettier-ignore
  // Lina's 3,000 over 6 months from September: 500 off it, 2,500 still owed when she leaves
  const id = await advance(a.id, who.Lina, "3000", 6, "2027-09");
  const paid = await payAdvance(SUPER, id, payAdvanceInput.parse({ from: bank, date: "2027-09-29" }));
  if (!paid.ok) throw new Error(paid.error.message);
});
beforeEach(() => on("2027-10-15"));
afterAll(async () => {
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
  vi.useRealTimers();
});

it("waits for the last day, and for the month before it", async () => {
  on("2027-10-10");
  expect(await last(who.Ibrahim, "2027-10-10")).toBeNull();
  expect(await leaves(who.Ibrahim, "2027-10-15")).toBe("ok");
  await leaveTaken(a.id, who.Ibrahim, "2027-10-05", {}, unpaid("basic"));
  expect(await last(who.Ibrahim, "2027-10-10")).toEqual({ month: "2027-10", run: null, before: null });
  expect(await finalize(who.Ibrahim)).toBe("future");
  expect((await draftOf(a.id, "2027-10")).map((r) => r.id)).not.toContain(who.Ibrahim); // a run of its own
  on("2027-09-29");
  expect(await month("2027-09")).toBe("ok"); // all four are in it
  on("2027-10-10");
  expect(code(await takeBackLeaving(SUPER, who.Ibrahim))).toBe("ok");
  expect(await leaves(who.Ibrahim, "2027-11-05")).toBe("ok");
  expect(await last(who.Ibrahim, "2027-10-10")).toMatchObject({ month: "2027-11", before: "2027-10" });
  expect(code(await takeBackLeaving(SUPER, who.Ibrahim))).toBe("ok");
  expect(await leaves(who.Ibrahim, "2027-10-15")).toBe("ok");
});

it("1,676.67: 15 days of 30 less a day off basic, with what HR adds to it", async () => {
  expect((await draft(who.Ibrahim)).line).toMatchObject({ pay: 1676_67, net: 1676_67, leave: -73_33 });
  expect(await bonus(who.Ibrahim)).toBe("ok");
  expect((await draft(who.Ibrahim)).line.net).toBe(1776_67);
  const [b] = await db().select().from(salaryAdjustment).where(eq(salaryAdjustment.employmentId, who.Ibrahim));
  expect(code(await removeAdjustment(SUPER, b.id))).toBe("ok");
  expect(await bonus(who.Ibrahim, "2027-11")).toBe("left");
});

it("finalized on its own and paid, beside the month", async () => {
  expect(code(await finalizeLast(SUPER, who.Ibrahim, { seen: "1-1-1" }))).toBe("stale");
  expect(await finalize(who.Ibrahim)).toBe("ok");
  expect(await finalize(who.Ibrahim)).toBe("finalized");
  expect(code(await takeBackLeaving(SUPER, who.Ibrahim))).toBe("last_salary"); // still his last day, but it is fixed
  expect((await entries(a.id)).at(-1)).toMatchObject({ kind: "salary", lines: { salary: 1676.67, salaries_to_pay: -1676.67 } }); // prettier-ignore
  const run = (await last(who.Ibrahim, "2027-10-15"))!.run!;
  expect((await sheetOf(run.id)).map((r) => [r.name, r.line.net])).toEqual([["Ibrahim Example", 1676_67]]);
  expect(await leaversOf(a.id, "2027-10")).toEqual([{ id: who.Ibrahim, name: "Ibrahim Example", finalizedOn: "2027-10-15" }]); // prettier-ignore
  on("2027-10-20");
  expect(code(await markPaid(SUPER, run.id, paidInput.parse({ paidOn: "2027-10-20", bankFrom: bank })))).toBe("ok");
});

it("takes what it can of an advance; the rest stays owed in Accounts", async () => {
  on("2027-10-20");
  expect(await leaves(who.Lina, "2027-10-15")).toBe("ok");
  expect((await draft(who.Lina)).line).toMatchObject({ pay: 1750_00, advance: -1750_00, net: 0 });
  expect(await finalize(who.Lina)).toBe("ok");
  expect((await entries(a.id)).at(-1)).toMatchObject({ lines: { salary: 1750, people_owe: -1750 } });
  expect(await advancesOf([who.Lina])).toMatchObject([{ owed: 750_00, taken: 2250_00 }]);
});

it("Accounts waits for everybody: the month and each last salary", async () => {
  on("2027-10-31");
  expect(await salariesIn(db(), a.id, "2027-10", "2027-10-31")).toBe("open");
  expect(await month("2027-10")).toBe("ok"); // only Rana and Noor are left in it
  expect(await salariesIn(db(), a.id, "2027-10", "2027-10-31")).toBe("done");
});

it("a leaving written down after the month was paid: what was paid too much is owed by them, nothing is paid (DR-62)", async () => {
  on("2027-11-02");
  expect(await leaves(who.Rana, "2027-10-20")).toBe("ok");
  expect(await last(who.Rana, "2027-11-02")).toMatchObject({ month: "2027-11", run: null });
  expect((await draft(who.Rana, "2027-11")).line).toMatchObject({ arrears: -1166_67, pay: 0, net: 0, carried: -1166_67 }); // prettier-ignore
  const before = (await entries(a.id)).length;
  expect(await finalize(who.Rana, "2027-11")).toBe("ok");
  const after = await entries(a.id);
  expect(after.length).toBe(before + 1);
  expect(after.at(-1)).toMatchObject({ kind: "salary", lines: { people_owe: 1166.67, salary: -1166.67 } });
});

it("a move in mid-month pays each side its days (B2)", async () => {
  on("2027-11-10");
  const move = leavingInput.parse({ lastDay: "2027-11-15", reason: "moved", to: b.id });
  expect(code(await removeStaff(SUPER, who.Noor, move))).toBe("ok");
  const there = (await staffRecord(who.Noor))!.employments[0];
  expect(there).toMatchObject({ institutionId: b.id, joinedOn: "2027-11-16" });
  // nothing is worked out there until its HR gives a job and a salary
  expect(await draftOf(b.id, "2027-11")).toEqual([]);
  const salary = { basic: 3000, allowance: {}, newAllowance: null, newAllowanceAmount: null, fromMonth: "2028-02" };
  const job = { jobTitleId: await listItem(b.id, "job_title", "Office assistant"), departmentId: await listItem(b.id, "department", "Office") }; // prettier-ignore
  const rest = {
    joinedOn: "2027-11-16",
    contractType: null,
    probationEnds: null,
    contractEnds: null,
    ministryNo: null,
  };
  const seen = stamp(sectionOf((await staffRecord(there.id))!.member, "job"));
  const none = { earlierInstitution: null, earlierFrom: null, earlierTo: null };
  expect(code(await saveStaffSection(SUPER, there.id, "job", { ...job, ...rest, ...none, seen }))).toBe("ok");
  expect(code(await saveSalary(SUPER, there.id, { ...salary, seen: stamp([]) }))).toBe("ok");
  expect((await salariesOf(there.id)).map((s) => s.month)).toEqual(["2027-11"]); // the first one starts with them
  expect((await draftOf(b.id, "2027-11")).map((r) => [r.name, r.line.net])).toEqual([["Noor Example", 1500_00]]);
  expect((await draft(who.Noor, "2027-11")).line.net).toBe(1750_00); // 15 of 30 days of 3,500
  expect((await draftOf(a.id, "2027-11")).map((r) => r.id)).not.toContain(who.Noor);
});

it("whoever comes back has an employment of its own, beside the one already paid", async () => {
  on("2027-11-02");
  const back = await makeActiveAgain(SUPER, who.Ibrahim, comeBackInput.parse({ joinedOn: "2027-11-01" }));
  expect(code(back)).toBe("ok");
  const id = (back as { id: string }).id;
  expect([await personSlips(id), (await personSlips(who.Ibrahim)).length]).toEqual([[], 2]);
  expect(await last(who.Ibrahim, "2027-11-02")).toMatchObject({ month: "2027-10", run: { paidOn: "2027-10-20" } });
  expect((await draftOf(a.id, "2027-11")).find((r) => r.id === id)!.line.net).toBe(3500_00);
  const job = async (joinedOn: string) => {
    const m = await member(id);
    const { jobTitleId, departmentId, contractType, probationEnds, contractEnds, ministryNo } = m;
    const same = { jobTitleId: jobTitleId!, departmentId: departmentId!, contractType, probationEnds, contractEnds, ministryNo }; // prettier-ignore
    const none = { earlierInstitution: null, earlierFrom: null, earlierTo: null };
    return code(await saveStaffSection(SUPER, id, "job", { ...same, ...none, joinedOn, seen: stamp(sectionOf(m, "job")) })); // prettier-ignore
  };
  expect(await job("2027-10-14")).toBe("staff_employment_one"); // employed here until the 15th, as before
  expect(await job("2027-11-03")).toBe("ok");
});
