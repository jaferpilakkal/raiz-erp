import { describe, expect, it } from "vitest";
import { below85, salaryLine, type Leave, type Part, type Person } from "@/lib/payroll";

// The wireframe's October 2027 of Raiz Learning Centre (H7, H5): its figures are the contract (plan M18, task 5).
const holidays = [{ from: "2027-12-02", to: "2027-12-03" }];
const OCT = { month: "2027-10", first: "2027-09", holidays };
/** A month paid in full, as Finalize writes it. */
const paid = (month: string, dirhams: number): Part => ({ month, leaveId: null, fils: dirhams * 100 });

const leave = (id: string, from: string, to: string, more: Partial<Leave> = {}): Leave => ({
  id,
  from,
  to,
  half: false,
  decision: null,
  unpaidFrom: null,
  removed: false,
  ...more,
});
const unpaid = (unpaidFrom: Leave["unpaidFrom"]) => ({ decision: "unpaid" as const, unpaidFrom });
const person = (basic: number, allowance: number, more: Partial<Person> = {}): Person => ({
  joined: "2025-01-15",
  lastDay: null,
  salary: [{ from: "2025-01", basic, allowances: [{ name: "Housing", amount: allowance }] }],
  leaves: [],
  adjustments: [],
  advances: [],
  settled: [paid("2027-09", basic + allowance)],
  carried: 0,
  ...more,
});
const openDay = [{ id: "b", kind: "bonus" as const, fils: 300_00, what: "Open day" }];
const advance = (fils: number, months: number, first: string, taken = 0) => [
  { id: "a", on: `${first}-10`, fils, months, first, taken, owed: fils - taken },
];
const yusuf = leave("y", "2027-09-30", "2027-09-30", { half: true });

const STAFF: Record<string, Person> = {
  Maryam: person(4500, 2500),
  Ahmed: person(3600, 1900, { adjustments: openDay, advances: advance(1000_00, 2, "2027-09", 500_00) }),
  Omar: person(3400, 1600, { advances: advance(800_00, 1, "2027-10") }),
  Sara: person(3600, 1400, {
    adjustments: openDay,
    leaves: [
      leave("s1", "2027-10-12", "2027-10-13", { decision: "paid_medical" }),
      leave("s2", "2027-11-01", "2027-12-10"),
    ],
  }),
  Salma: person(3400, 1600, {
    adjustments: openDay,
    leaves: [leave("l", "2027-10-07", "2027-10-07", unpaid("allowances"))],
  }),
  Yusuf: person(3200, 1300, {
    leaves: [yusuf, leave("y2", "2027-10-25", "2027-10-25", { decision: "paid_special" })],
  }),
  Noor: person(3200, 1300, { leaves: [leave("n", "2027-10-21", "2027-10-22")] }),
  Bilal: person(3000, 1500, {
    leaves: [leave("b", "2027-10-20", "2027-10-20", { half: true, ...unpaid("basic") })],
  }),
  Rana: person(3500, 1500),
  Lina: person(3200, 1300),
  Hana: person(2800, 1200, { adjustments: [{ id: "d", kind: "deduction", fils: 50_00, what: "Lost entry card" }] }),
  Khadija: {
    ...person(2200, 0, { joined: "2027-10-18", settled: [] }),
    salary: [
      {
        from: "2027-10",
        basic: 2200,
        allowances: [
          { name: "Housing", amount: 900 },
          { name: "Transport", amount: 400 },
        ],
      },
    ],
  },
};

describe("October 2027 as drawn (H7)", () => {
  const lines = Object.fromEntries(Object.entries(STAFF).map(([name, p]) => [name, salaryLine(p, OCT)]));

  it.each([
    ["Maryam", 7000_00, 7000_00],
    ["Ahmed", 5800_00, 5300_00],
    ["Omar", 5000_00, 4200_00],
    ["Sara", 5300_00, 5300_00],
    ["Salma", 5246_67, 5246_67],
    ["Yusuf", 4446_67, 4446_67],
    ["Noor", 4286_67, 4286_67],
    ["Bilal", 4450_00, 4450_00],
    ["Rana", 5000_00, 5000_00],
    ["Lina", 4500_00, 4500_00],
    ["Hana", 3950_00, 3950_00],
    ["Khadija", 1633_33, 1633_33],
  ])("%s", (name, pay, net) => {
    expect(lines[name]).toMatchObject({ pay, net, carried: 0 });
  });

  it("the totals", () => {
    const total = (
      k: "basic" | "allowances" | "leave" | "bonus" | "deduction" | "arrears" | "pay" | "advance" | "net",
    ) => Object.values(lines).reduce((s, l) => s + l[k], 0);
    expect([total("basic"), total("allowances"), total("leave")]).toEqual([38426_67, 17706_66, -316_66]);
    expect([total("bonus"), total("deduction"), total("arrears")]).toEqual([900_00, -50_00, -53_33]);
    expect([total("pay"), total("advance"), total("net")]).toEqual([56613_34, -1300_00, 55313_34]);
  });

  it("where a figure comes from", () => {
    expect(lines.Khadija).toMatchObject({ basic: 1026_67, allowances: 606_66 });
    expect(lines.Noor.items.find((i) => i.column === "leave")).toMatchObject({
      how: "off basic salary: 3,200 ÷ 30 × 2",
      fils: -213_33,
    });
    expect(lines.Salma.items.find((i) => i.column === "leave")).toMatchObject({ how: "off allowances: 1,600 ÷ 30" });
    expect(lines.Yusuf.items.find((i) => i.column === "arrears")).toMatchObject({
      how: "off basic salary: 3,200 ÷ 60",
    });
  });

  it("the days worked of 30: unpaid leave comes off, a half day is half", () => {
    const days = (n: string) => lines[n].days;
    expect([days("Omar"), days("Noor"), days("Bilal"), days("Khadija")]).toEqual([30, 28, 29.5, 14]);
    expect(lines.Omar.items.at(-1)).toMatchObject({ what: "Advance repayment", how: "advance of 10 Oct 2027" });
    const none = person(3000, 0, { leaves: [leave("z", "2027-10-07", "2027-10-07", unpaid("allowances"))] });
    expect(salaryLine(none, OCT)).toMatchObject({ days: 29, leave: 0 }); // unpaid, though nothing comes off
  });

  it("only Omar receives less than 85%", () => {
    expect(Object.keys(lines).filter((n) => below85(lines[n]))).toEqual(["Omar"]);
  });
});

describe("a last salary (H5)", () => {
  const ibrahim = person(2200, 1300, {
    lastDay: "2027-10-15",
    leaves: [leave("i", "2027-10-05", "2027-10-05", unpaid("basic"))],
  });
  it("pays the days employed, less unpaid leave", () => {
    expect(salaryLine(ibrahim, { ...OCT, last: true })).toMatchObject({ leave: -73_33, net: 1676_67 });
  });
  it("takes all that is left of an advance, up to the pay", () => {
    const owing = { ...ibrahim, advances: advance(6000_00, 6, "2027-09", 1000_00) };
    expect(salaryLine(owing, { ...OCT, last: true })).toMatchObject({ advance: -1676_67, net: 0 });
  });
});

describe("days employed", () => {
  const pay = (month: string, joined: string, lastDay: string | null = null) =>
    salaryLine(person(3000, 0, { joined, lastDay, settled: [] }), { ...OCT, month, first: month }).pay;
  it.each([
    ["the 1st of a long month", "2027-10", "2027-10-01", 3000_00],
    ["the 2nd: 30 days of 31", "2027-10", "2027-10-02", 3000_00],
    ["the 31st", "2027-10", "2027-10-31", 100_00],
    ["the 1st of February: a whole month", "2027-02", "2027-02-01", 3000_00],
    ["the 2nd of February", "2027-02", "2027-02-02", 2700_00],
  ])("joined on %s", (_, month, joined, fils) => expect(pay(month, joined)).toBe(fils));
  it("leaving on the last day is a whole month", () =>
    expect(pay("2027-02", "2025-01-01", "2027-02-28")).toBe(3000_00));
});

describe("after Finalize", () => {
  const NOV = { ...OCT, month: "2027-11" };
  const months = (dirhams: number) => [paid("2027-09", dirhams), paid("2027-10", dirhams)];
  const noor = (l: Partial<Leave>, parts: Part[]) =>
    salaryLine(
      person(3200, 1300, { leaves: [leave("n", "2027-10-21", "2027-10-22", l)], settled: [...months(4500), ...parts] }),
      NOV,
    );
  const taken: Part = { month: "2027-10", leaveId: "n", fils: -213_33 };

  it("a leave verified as paid later gives the money back", () => {
    const line = noor({ decision: "paid_medical" }, [taken]);
    expect(line.arrears).toBe(213_33);
    expect(line.parts).toContainEqual({ month: "2027-10", leaveId: "n", fils: 213_33 });
  });
  it("changed twice nets to its last state, and is not counted again", () => {
    const back: Part = { month: "2027-10", leaveId: "n", fils: 213_33 };
    expect(noor({ decision: "paid_medical" }, [taken, back]).arrears).toBe(0);
    expect(noor(unpaid("total"), [taken, back]).arrears).toBe(-300_00);
    expect(noor(unpaid("basic"), [taken]).arrears).toBe(0);
  });
  it("a leave entered by mistake and removed comes back", () => {
    expect(noor({ removed: true }, [taken]).arrears).toBe(213_33);
  });
  it("someone entered after the month was finalized gets its days as an arrear, once", () => {
    const late = person(3000, 0, { joined: "2027-10-28", settled: [] });
    expect(salaryLine(late, NOV).arrears).toBe(400_00);
    expect(salaryLine({ ...late, settled: [paid("2027-10", 400)] }, NOV).arrears).toBe(0);
  });
  it("months before the first one finalized here, and before joining, are never looked at", () => {
    const old = person(3000, 0, { leaves: [leave("o", "2027-08-02", "2027-08-03", unpaid("basic"))] });
    expect(salaryLine(old, OCT).arrears).toBe(0);
    expect(salaryLine(person(3000, 0, { joined: "2027-11-01", settled: [] }), NOV).arrears).toBe(0);
  });
  it("a last day written down after the month was paid takes the days too many back", () => {
    const left = person(3000, 0, { lastDay: "2027-10-15", settled: months(3000) });
    expect(salaryLine(left, { ...NOV, last: true })).toMatchObject({ basic: 0, arrears: -1500_00, pay: 0, carried: -1500_00 }); // prettier-ignore
  });
  it("a raise changes its own months only", () => {
    const salary = [
      { from: "2025-01", basic: 3000, allowances: [] },
      { from: "2027-11", basic: 3600, allowances: [] },
    ];
    const p = person(0, 0, { salary, leaves: [leave("r", "2027-10-21", "2027-10-21")], settled: months(3000) });
    expect(salaryLine(p, NOV)).toMatchObject({ basic: 3600_00, arrears: -100_00 });
  });
});

describe("advances", () => {
  const line = (month: string, taken: number, more: Partial<Person> = {}) =>
    salaryLine(person(3000, 0, { advances: advance(1000_00, 3, "2027-10", taken), ...more }), { ...OCT, month, first: month }); // prettier-ignore
  it("1,000 over 3 months comes back whole", () => {
    const parts = [line("2027-10", 0), line("2027-11", 333_33), line("2027-12", 666_67)].map((l) => -l.advance);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1000_00);
    expect(Math.max(...parts) - Math.min(...parts)).toBe(1);
  });
  it("starts in its first month", () => expect(line("2027-09", 0).advance).toBe(0));
  it("what a pay could not cover comes with the next part", () => {
    expect(line("2027-11", 100_00).advance).toBe(-566_67);
  });
  it("what the person paid back themselves is not taken again", () => {
    const advances = [{ ...advance(1000_00, 3, "2027-10")[0], owed: 120_00 }];
    expect(line("2027-10", 0, { advances }).advance).toBe(-120_00);
  });
});

describe("never below 0", () => {
  const leaves = [leave("all", "2027-10-01", "2027-10-29", unpaid("total"))];
  const adjustments = [{ id: "d", kind: "deduction" as const, fils: 1000_00, what: "Broken tablet" }];
  it("what is left over is the next month's", () => {
    const line = salaryLine(person(3000, 0, { leaves, adjustments, advances: advance(500_00, 1, "2027-10") }), OCT);
    expect(line).toMatchObject({ leave: -2100_00, pay: 0, advance: 0, net: 0, carried: -100_00 });
    const settled = [
      paid("2027-09", 3000),
      paid("2027-10", 3000),
      { month: "2027-10", leaveId: "all", fils: -2100_00 },
    ];
    const next = salaryLine(person(3000, 0, { leaves, settled, carried: line.carried }), { ...OCT, month: "2027-11" });
    expect(next).toMatchObject({ arrears: -100_00, net: 2900_00 });
  });
});
