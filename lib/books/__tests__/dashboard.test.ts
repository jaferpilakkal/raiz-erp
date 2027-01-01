import { describe, expect, it } from "vitest";
import { lateFirst, needsAction, owedByKind, resultByMonth, resultOf, type Pending } from "../dashboard";
import type { Owed } from "../owed";
import type { Sum } from "../reports";
import type { Waiting } from "../waiting";
import { NEEDS_ACTION, OWED_BY, OWED_TO, RESULTS, RESULTS_WITH_VAT } from "./golden";

const TODAY = "2027-10-14";
const NAMES = { card_waiting: "POS", nomod_waiting: "Nomod", cheque_waiting: "Cheques" };
const wait = (key: Waiting["key"], day: string, aed: number): Waiting => ({ item: day, key, day, no: "", reference: null, fils: aed * 100 }); // prettier-ignore
const owe = (key: Owed["key"], who: string | null, aed: number, more: Partial<Owed> = {}): Owed => ({
  ...{ item: `${key} ${who}`, key, partyId: null, who, kind: null, what: "", reference: null, dueOn: null },
  ...{ openedOn: "2027-10-08", atStart: false, fils: aed * 100, ...more },
});
// the wireframe's A1
const OWED = [
  owe("bills", "Example Stationers", -441, { dueOn: "2027-10-20" }),
  owe("bills", "Example Bus Company", -2310, { dueOn: "2027-10-15" }),
  owe("people_owe", "Ahmed Example", 500, { openedOn: "2027-09-10", what: "advance" }),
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
const texts = (p: Partial<Pending>, today = TODAY) =>
  needsAction({ ...PENDING, ...p }, NAMES, today).map((a) => [a.tag, a.text.replace(" (advance)", "")]);

describe("what needs action (A1, §2.12)", () => {
  it("is the wireframe's list, what is late first", () => expect(texts({})).toEqual(NEEDS_ACTION));

  it("leads to the screen that settles it, in the books it is about", () => {
    expect(needsAction(PENDING, NAMES, TODAY).map((a) => "href" in a && a.href.replace("institution=i1", "i"))).toEqual(
      [
        "/accounts/on-its-way?i",
        "/accounts/day-close?i&day=2027-10-13",
        "/accounts/owed?i&pay=s1",
        "/accounts/add?i&form=pay_bill",
        "/accounts/add?i&form=pay_bill",
        "/accounts/on-its-way?i",
        "/accounts/owed?i",
        "/accounts/month-close?i&account=b1&month=2027-09",
        "/accounts/month-close?i",
      ],
    );
  });

  it("asks for a look at what the other institution entered here (DR-80)", () => {
    const none = {
      waiting: [],
      toCheck: [],
      advances: [],
      salaries: [],
      owed: [],
      openDay: null,
      openMonth: "2027-10",
      banks: [],
    };
    const e = { id: "e1", by: "Raiz Learning Centre", kind: "paid_by_other", what: "cleaning items", fils: 1050_00, on: "2027-10-11" }; // prettier-ignore
    const entered = [e, { ...e, kind: "reversal" }, { ...e, kind: "transfer_in" }];
    expect(texts({ ...none, entered })).toEqual([
      [
        "Check",
        "Entered by the other institution: Raiz Learning Centre paid for cleaning items, 1,050.00, 11 Oct 2027",
      ],
      [
        "Check",
        "Entered by the other institution: Raiz Learning Centre reversed cleaning items, 1,050.00, 11 Oct 2027",
      ],
      ["Check", "Entered by the other institution: Raiz Learning Centre sent a transfer, 1,050.00, 11 Oct 2027"],
    ]);
    const [row] = needsAction({ ...PENDING, ...none, entered: [e] }, NAMES, TODAY);
    expect(row).toMatchObject({ link: "Look", look: { institutionId: "i1", entryId: "e1", month: "2027-10" } });
  });

  it("asks for the salaries HR finalized: a month by the 1st after it, a last salary within 14 days", () => {
    const none = { waiting: [], toCheck: [], advances: [], owed: [], openDay: null, openMonth: "2027-10", banks: [] };
    const month = { id: "r1", month: "2027-10", who: null, lastDay: null, bank: 88_500_00, hand: 3_500_00 };
    const last = { ...month, id: "r2", who: "Ibrahim Example", lastDay: "2027-10-15", bank: 1_676_67, hand: 0 };
    const on = (day: string) => needsAction({ ...PENDING, ...none, salaries: [last, month] }, NAMES, day);
    expect(on("2027-10-29")).toEqual([
      { tag: "Today", role: "warning", text: "Last salary to pay: Ibrahim Example, 1,676.67", link: "Pay", href: "/accounts/owed?institution=i1&salary=r2" }, // prettier-ignore
      { tag: "3 days", role: "neutral", text: "Salaries to pay: Oct 2027, 92,000.00", link: "Pay", href: "/accounts/owed?institution=i1&salary=r1" }, // prettier-ignore
    ]);
    expect(
      on("2027-11-02")
        .filter((a) => a.link === "Pay")
        .map((a) => a.tag),
    ).toEqual(["Late", "Late"]);
  });

  it("a count sent to the super admin stands in place of its day", () => {
    const none = { waiting: [], toCheck: [], advances: [], owed: [], openMonth: "2027-10", banks: [] };
    const count = (day: string) => ({ day, differences: [{ box: "Cash in hand", fils: -50_00 }, { box: "Petty cash", fils: 10_00 }] }); // prettier-ignore
    const on = (day: string) => needsAction({ ...PENDING, ...none, openDay: "2027-10-13", counts: [count(day)] }, NAMES, TODAY); // prettier-ignore
    expect(on("2027-10-13")).toEqual([
      { tag: "Today", role: "warning", text: "13 Oct 2027 sent to super admin: Cash in hand short 50.00, Petty cash over 10.00", link: "Day close", href: "/accounts/day-close?institution=i1&day=2027-10-13" }, // prettier-ignore
    ]);
    expect(on(TODAY).map((a) => a.text.slice(0, 11))).toEqual(["13 Oct 2027", "14 Oct 2027"]);
  });

  it("a line goes with its cause", () => {
    const done = { waiting: [], toCheck: [], advances: [], salaries: [], owed: [], openDay: null, openMonth: "2027-10", banks: [{ id: "b1", name: "Example Bank", next: "2027-10" }] }; // prettier-ignore
    expect(texts(done)).toEqual([]);
  });

  it("a payout is late after 5 days, a bill shows 7 days ahead, a person's balance after 30 days", () => {
    const only = {
      toCheck: [],
      advances: [],
      salaries: [],
      openDay: null,
      openMonth: "2027-10",
      banks: [],
      waiting: [],
      owed: [],
    };
    expect(texts({ ...only, waiting: [wait("card_waiting", "2027-10-09", 100)] })).toEqual([]);
    expect(texts({ ...only, waiting: [wait("card_waiting", "2027-10-08", 100)] })).toHaveLength(1);
    const bill = (dueOn: string) => texts({ ...only, owed: [owe("bills", "Example", -100, { dueOn })] })[0]?.[0];
    expect(["2027-10-22", "2027-10-21", "2027-10-14", "2027-10-13"].map(bill)).toEqual([undefined, "7 days", "Today", "Late"]); // prettier-ignore
    const person = (openedOn: string) => texts({ ...only, owed: [owe("owe_people", "Sara Example", -200, { openedOn, what: "ink" })] }); // prettier-ignore
    expect(person("2027-09-14")).toEqual([]);
    expect(person("2027-09-13")).toEqual([["31 days", "The school owes Sara Example 200.00 (ink)"]]);
  });

  it("a day left open for longer is late, and several institutions' late lines come first", () => {
    expect(texts({ openDay: "2027-10-12" }).slice(0, 2)).toEqual([NEEDS_ACTION[0], ["Late", "12 Oct 2027 is not closed"]]); // prettier-ignore
    const [a, b] = [{ role: "neutral" }, { role: "danger" }] as const;
    expect(lateFirst([a, b, a])).toEqual([b, a, a]);
  });
});

describe("the dashboard's figures", () => {
  const sum = (type: Sum["type"], month: string, aed: number): Sum => ({ institutionId: "i1", key: null, name: type, type, sort: 0, month, fils: aed * 100 }); // prettier-ignore
  it("income, expenses and what is left, by month and for the year", () => {
    const sums = RESULTS.months.flatMap(([month, income, expenses]) => [
      sum("income", month as string, -(income as number)),
      sum("expense", month as string, expenses as number),
    ]);
    const r = resultOf(sums);
    expect([r.income, r.expenses, r.left].map((f) => f / 100)).toEqual(RESULTS.year);
    const months = resultByMonth(sums, "2027-09-01", TODAY);
    expect(months.map((m) => [m.month, m.income / 100, m.expenses / 100])).toEqual(RESULTS.months);
    expect(months.map((m) => m.soFar)).toEqual([false, true]);
    expect(resultOf([])).toEqual({ income: 0, expenses: 0, left: 0 });
  });
  it("each figure has the VAT in it unless it is switched, on its own", () => {
    const vat = { income: -10_910_00, expense: 380_00 };
    const [income, expenses, left] = RESULTS.year;
    const sums = [
      { ...sum("income", "2027-10", -income), vat: vat.income },
      { ...sum("expense", "2027-10", expenses), vat: vat.expense },
    ];
    const aed = (without?: object) => Object.values(resultOf(sums, without)).map((f) => f / 100);
    expect(aed()).toEqual(RESULTS_WITH_VAT.year);
    expect(aed({ income: true, expenses: true, left: true })).toEqual(RESULTS.year);
    expect(aed({ left: true })).toEqual([...RESULTS_WITH_VAT.year.slice(0, 2), left]);
    expect(resultByMonth(sums, "2027-10-01", TODAY, { income: true })[0].income / 100).toBe(income);
  });

  it("what is owed by kind; together without what the institutions owe each other", () => {
    const aed = (rows: { label: string; fils: number }[]) => Object.fromEntries(rows.map((r) => [r.label, r.fils / 100])); // prettier-ignore
    expect(aed(owedByKind(OWED, "to"))).toEqual(OWED_TO);
    expect(aed(owedByKind(OWED, "by"))).toEqual(OWED_BY);
    const both = [...OWED, owe("owe_other", "Raiz Learning Centre", -1000)];
    expect(aed(owedByKind(both, "to", true))).toEqual({ ...OWED_TO, "Raiz Global": 50 });
    expect(aed(owedByKind(both, "by", true))).toEqual(OWED_BY);
  });
});
