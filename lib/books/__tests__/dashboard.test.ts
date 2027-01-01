import { describe, expect, it } from "vitest";
import { byMonth, lateFirst, salaryToPay, tasksOf, type Pending } from "../dashboard";
import type { Owed } from "../owed";
import type { Sum } from "../reports";
import type { Waiting } from "../waiting";
import { MONTHS, TASKS } from "./golden";

const TODAY = "2027-10-14";
const wait = (key: Waiting["key"], day: string, aed: number): Waiting => ({ item: day, key, day, no: "", reference: null, fils: aed * 100, student: null, className: null }); // prettier-ignore
const owe = (key: Owed["key"], who: string | null, aed: number, more: Partial<Owed> = {}): Owed => ({
  ...{ item: `${key} ${who}`, key, partyId: null, who, kind: null, what: "", reference: null, dueOn: null },
  ...{ openedOn: "2027-10-08", atStart: false, fils: aed * 100, ...more },
});
// the wireframe's A1
const OWED = [
  owe("bills", "Example Stationers", -441, { dueOn: "2027-10-20" }),
  owe("bills", "Example Bus Company", -2310, { dueOn: "2027-10-15" }),
  owe("people_owe", "Ahmed Example", 500, { openedOn: "2027-09-10", what: "Salary advance" }),
  owe("people_owe", "Khalid Example", 500),
  owe("owe_people", "Sara Example", -200),
  owe("other_owes", "Raiz Global", 1050),
  owe("customers", "Community Club Example", 840, { dueOn: "2027-10-15" }),
  owe("deposits_paid", "DEWA", 12_000, { openedOn: "2027-09-01", atStart: true }),
  owe("deposits_held", "Example Canteen Services", -2000),
];
const PENDING: Pending = {
  institutionId: "i1",
  waiting: [
    wait("nomod_waiting", "2027-10-05", 6300),
    wait("nomod_waiting", "2027-10-12", 2100),
    wait("card_waiting", "2027-10-11", 4200),
    wait("cheque_waiting", "2027-10-07", 2100),
  ],
  toCheck: [{ fils: -315_00 }],
  advances: [{ id: "s1", who: "Omar Example", fils: 800_00 }],
  salaries: [],
  owed: OWED,
  openDay: "2027-10-13",
  counts: [],
  openMonth: "2027-09",
  banks: [{ id: "b1", name: "Example Bank", next: "2027-09" }],
  entered: [],
};
const tasks = (p: Partial<Pending>, today = TODAY) =>
  tasksOf({ ...PENDING, ...p }, today).map((t) => [t.task, t.details, t.when, t.late]);
const NONE = { waiting: [], toCheck: [], advances: [], salaries: [], owed: [], openDay: null, openMonth: "2027-10", banks: [] }; // prettier-ignore

describe("Tasks (A1, §2.12)", () => {
  it("is the fictional day's list, what is late first", () => expect(tasks({})).toEqual(TASKS));

  it("leads to the screen that settles it, in the books it is about", () => {
    expect(tasksOf(PENDING, TODAY).map((t) => [t.link, "href" in t && t.href.replace("institution=i1", "i")])).toEqual([
      ["Settle", "/accounts/pending?i"],
      ["Close", "/accounts/day-close?i&day=2027-10-13"],
      ["Pay", "/accounts/owed?i&pay=s1"],
      ["Pay", "/accounts/add?i&form=pay_bill"],
      ["Pay", "/accounts/add?i&form=pay_bill"],
      ["Resolve", "/accounts/pending?i"],
      ["View", "/accounts/owed?i"],
      ["Reconcile", "/accounts/month-close?i&account=b1&month=2027-09"],
      ["Close", "/accounts/month-close?i"],
    ]);
  });

  it("asks for a look at what the other institution entered here (DR-80)", () => {
    const e = { id: "e1", by: "Raiz Learning Centre", kind: "paid_by_other", what: "cleaning items", fils: 1050_00, on: "2027-10-11" }; // prettier-ignore
    const entered = [e, { ...e, kind: "reversal" }, { ...e, kind: "transfer_in" }];
    expect(tasks({ ...NONE, entered })).toEqual([
      ["Check entry", "Raiz Learning Centre: paid for cleaning items, 1,050.00", "11 Oct 2027", false],
      ["Check entry", "Raiz Learning Centre: reversed cleaning items, 1,050.00", "11 Oct 2027", false],
      ["Check entry", "Raiz Learning Centre: sent a transfer, 1,050.00", "11 Oct 2027", false],
    ]);
    const [row] = tasksOf({ ...PENDING, ...NONE, entered: [e] }, TODAY);
    expect(row).toMatchObject({ link: "View", look: { institutionId: "i1", entryId: "e1", month: "2027-10" } });
  });

  it("asks for the salaries HR finalized: a month by the 1st after it, a last salary within 14 days", () => {
    const month = { id: "r1", month: "2027-10", who: null, lastDay: null, bank: 88_500_00, hand: 3_500_00 };
    const last = { ...month, id: "r2", who: "Ibrahim Example", lastDay: "2027-10-15", bank: 1_676_67, hand: 0 };
    const on = (day: string) => tasksOf({ ...PENDING, ...NONE, salaries: [last, month] }, day);
    expect(on("2027-10-29")).toEqual([
      { task: "Last salary", details: "Ibrahim Example, 1,676.67", when: "Today", late: false, link: "Pay", href: "/accounts/owed?institution=i1&salary=r2" }, // prettier-ignore
      { task: "Salaries", details: "Oct 2027, 92,000.00", when: "1 Nov 2027", late: false, link: "Pay", href: "/accounts/owed?institution=i1&salary=r1" }, // prettier-ignore
    ]);
    expect(
      on("2027-11-02")
        .filter((t) => t.link === "Pay")
        .map((t) => t.late),
    ).toEqual([true, true]);
    expect(salaryToPay(month)).toEqual({ task: "Salaries", details: "Oct 2027, 92,000.00", dueOn: "2027-11-01" }); // the bell's
  });

  it("a count sent to the super admin stands in place of its day", () => {
    const count = (day: string) => ({ day, differences: [{ box: "Cash in hand", fils: -50_00 }, { box: "Petty cash", fils: 10_00 }] }); // prettier-ignore
    const on = (day: string) => tasksOf({ ...PENDING, ...NONE, openDay: "2027-10-13", counts: [count(day)] }, TODAY); // prettier-ignore
    expect(on("2027-10-13")).toEqual([
      { task: "Day close", details: "13 Oct 2027, sent to super admin: Cash in hand short 50.00, Petty cash over 10.00", when: "Today", late: false, link: "View", href: "/accounts/day-close?institution=i1&day=2027-10-13" }, // prettier-ignore
    ]);
    expect(on(TODAY).map((t) => t.details.slice(0, 11))).toEqual(["13 Oct 2027", "14 Oct 2027"]);
  });

  it("a line goes with its cause", () => {
    expect(tasks({ ...NONE, banks: [{ id: "b1", name: "Example Bank", next: "2027-10" }] })).toEqual([]);
  });

  it("a payout is late after 5 days, a bill shows 7 days ahead, a person's balance after 30 days", () => {
    expect(tasks({ ...NONE, waiting: [wait("card_waiting", "2027-10-09", 100)] })).toEqual([]);
    expect(tasks({ ...NONE, waiting: [wait("card_waiting", "2027-10-08", 100)] })).toEqual([["POS settlement", "100.00", "8 Oct 2027", true]]); // prettier-ignore
    const bill = (dueOn: string) => tasks({ ...NONE, owed: [owe("bills", "Example", -100, { dueOn })] })[0]?.slice(2);
    expect(["2027-10-22", "2027-10-21", "2027-10-14", "2027-10-13"].map(bill)).toEqual([undefined, ["21 Oct 2027", false], ["Today", false], ["13 Oct 2027", true]]); // prettier-ignore
    const person = (key: Owed["key"], openedOn: string) => tasks({ ...NONE, owed: [owe(key, "Sara Example", 200, { openedOn, what: "ink" })] }); // prettier-ignore
    expect(person("owe_people", "2027-09-14")).toEqual([]);
    expect(person("owe_people", "2027-09-13")).toEqual([["Repayment", "Sara Example, 200.00", "13 Sep 2027", false]]);
    expect(person("people_owe", "2027-09-13")).toEqual([["Cash advance", "Sara Example, 200.00", "13 Sep 2027", false]]); // prettier-ignore
  });

  it("today is there to close, a day left open for longer is late, and late tasks of several institutions come first", () => {
    expect(tasks({ ...NONE, openDay: TODAY })).toEqual([["Day close", "14 Oct 2027", "Today", false]]);
    expect(tasks({ openDay: "2027-10-12" }).slice(0, 2)).toEqual([TASKS[0], ["Day close", "12 Oct 2027", "", true]]);
    const [a, b] = [{ late: false }, { late: true }];
    expect(lateFirst([a, b, a])).toEqual([b, a, a]);
  });
});

it("the chart's months: income and expenses with the VAT in them, a month with nothing too", () => {
  const sum = (type: Sum["type"], month: string, aed: number, vat: number): Sum => ({ institutionId: "i1", key: null, name: type, type, sort: 0, month, fils: aed * 100, vat: vat * 100 }); // prettier-ignore
  const sums = MONTHS.flatMap(([month, income, expenses]) => [
    sum("income", month as string, 10 - (income as number), -10),
    sum("expense", month as string, (expenses as number) - 20, 20),
  ]);
  const months = byMonth(sums, "2027-08-15", TODAY).map((m) => [m.month, m.income / 100, m.expenses / 100]);
  expect(months).toEqual([["2027-08", 0, 0], ...MONTHS]);
});
