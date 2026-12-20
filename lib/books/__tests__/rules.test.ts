import { describe, expect, it } from "vitest";
import { countsOn, daysBetween, monthEnd, nextDay, nextMonth, yearStart } from "../dates";
import { filsFrom, vatOf, withTick } from "../money";
import * as rule from "../rules";
import type { Line, Place } from "../rules";

// The golden figures are the wireframe's (docs/wireframes/raiz-accounts-wireframe.html, A2 and A4 to A6): the contract
// of the Accounts portal's posting rules (plan M17, task 2).
const BANK: Place = { account: "bank" };
const CASH: Place = { key: "cash" };
const cat = (name: string): Place => ({ account: name });

/** Lines as `[name, AED]`, the name being the key, the account, the item or the account a new item is opened on. */
const read = (lines: Line[] | null) =>
  lines!.map(({ at, fils }) => [
    "key" in at ? at.key : "account" in at ? at.account : "item" in at ? at.item : `new ${at.opens.key}`,
    fils / 100,
  ]);
const bill = (beforeVat: number, vat: number, deduction = 0, extra = 0) => ({ beforeVat, vat, deduction, extra });

const FORMS: [string, Line[] | null, [string, number][]][] = [
  [
    "Record an expense",
    rule.expense(bill(100000, 5000, 5000, 1000), cat("Utilities - Printer"), BANK),
    [
      ["Utilities - Printer", 960],
      ["vat_reclaim", 50],
      ["bank", -1010],
    ],
  ],
  [
    "Record a bill to pay later",
    rule.expense(bill(42000, 2100), cat("Office Items"), { opens: { key: "bills", what: "Bill 2291" } }),
    [
      ["Office Items", 420],
      ["vat_reclaim", 21],
      ["new bills", -441],
    ],
  ],
  [
    "Record an expense, paid by a person",
    rule.expense(bill(20000, 0), cat("Office Items"), { opens: { key: "owe_people", what: "Printer ink" } }),
    [
      ["Office Items", 200],
      ["new owe_people", -200],
    ],
  ],
  [
    "Record an expense, paid by a person who holds the school's money: all of it comes off",
    rule.expense(bill(30000, 1500), cat("Programs"), { opens: { key: "owe_people", what: "Prizes" } }, [
      { item: "to khalid", fils: 50000 },
    ]),
    [
      ["Programs", 300],
      ["vat_reclaim", 15],
      ["to khalid", -315],
    ],
  ],
  [
    "Record an expense, paid by a person who holds less than it cost: the rest is owed to them",
    rule.expense(bill(30000, 1500), cat("Programs"), { opens: { key: "owe_people", what: "Prizes" } }, [
      { item: "september", fils: 10000 },
      { item: "october", fils: 15000 },
    ]),
    [
      ["Programs", 300],
      ["vat_reclaim", 15],
      ["september", -100],
      ["october", -150],
      ["new owe_people", -65],
    ],
  ],
  [
    "Get money back from a supplier",
    rule.opposite(rule.expense(bill(20000, 1000), cat("Utilities - Printer"), BANK)),
    [
      ["Utilities - Printer", -200],
      ["vat_reclaim", -10],
      ["bank", 210],
    ],
  ],
  [
    "Pay a bill, part of the second",
    rule.payOff([{ item: "august", fils: -231000 }, { item: "september", fils: -100000 }], 250000, BANK), // prettier-ignore
    [
      ["august", 2310],
      ["september", 190],
      ["bank", -2500],
    ],
  ],
  [
    "Receive income owed",
    rule.payOff([{ item: "hall hire", fils: 84000 }], 84000, BANK),
    [
      ["hall hire", -840],
      ["bank", 840],
    ],
  ],
  [
    "Transfer",
    rule.move(CASH, BANK, 2000000),
    [
      ["bank", 20000],
      ["cash", -20000],
    ],
  ],
  [
    "Give money to a person",
    rule.move(BANK, { opens: { key: "people_owe", what: "Personal purchase" } }, 50000),
    [
      ["new people_owe", 500],
      ["bank", -500],
    ],
  ],
  [
    "Deposit taken",
    rule.move({ opens: { key: "deposits_held", what: "Canteen contract" } }, BANK, 200000),
    [
      ["bank", 2000],
      ["new deposits_held", -2000],
    ],
  ],
  [
    "Paid for the other institution, the payer's half",
    rule.move(BANK, { opens: { key: "other_owes", what: "Cleaning items" } }, 105000),
    [
      ["new other_owes", 1050],
      ["bank", -1050],
    ],
  ],
  [
    "Paid for the other institution, the other half",
    rule.expense(bill(100000, 5000), cat("Cleaning Items"), { opens: { key: "owe_other", what: "Cleaning items" } }),
    [
      ["Cleaning Items", 1000],
      ["vat_reclaim", 50],
      ["new owe_other", -1050],
    ],
  ],
  [
    "Receive income",
    rule.income(120000, 6000, { key: "others" }, BANK),
    [
      ["bank", 1260],
      ["others", -1200],
      ["vat_owed", -60],
    ],
  ],
  [
    "Income to collect later",
    rule.income(80000, 4000, { key: "others" }, { opens: { key: "customers", what: "Hall hire, 10 October" } }),
    [
      ["new customers", 840],
      ["others", -800],
      ["vat_owed", -40],
    ],
  ],
  [
    "A fee of 1,260 on the card machine",
    rule.income(120000, 6000, { key: "fees" }, { opens: { key: "card_waiting", what: "RLC-0410", paymentId: "p" } }),
    [
      ["new card_waiting", 1260],
      ["fees", -1200],
      ["vat_owed", -60],
    ],
  ],
  [
    "A refund of 525",
    rule.refund(50000, 2500, BANK),
    [
      ["refund", 500],
      ["vat_owed", 25],
      ["bank", -525],
    ],
  ],
  [
    "A card payout",
    rule.settle([{ item: "0405", fils: 210000 }, { item: "0406", fils: 210000 }], 413700, BANK), // prettier-ignore
    [
      ["bank", 4137],
      ["card_fees", 63],
      ["0405", -2100],
      ["0406", -2100],
    ],
  ],
  [
    "A payout that takes in a receipt cancelled after it was settled",
    rule.settle([{ item: "0405", fils: 210000 }, { item: "cancelled", fils: -105000 }], 105000, BANK), // prettier-ignore
    [
      ["bank", 1050],
      ["0405", -2100],
      ["cancelled", 1050],
    ],
  ],
  [
    "A cash box 50.00 short",
    rule.cashDifference(CASH, -5000, "Cash difference, 13 Oct"),
    [
      ["cash", -50],
      ["new cash_over_short", 50],
    ],
  ],
  [
    "A cash box 5.00 over",
    rule.cashDifference(CASH, 500, "Cash difference, 13 Oct"),
    [
      ["cash", 5],
      ["new cash_over_short", -5],
    ],
  ],
  [
    "A purchase of 30.00 found after a close 50.00 short",
    rule.againstDifference(rule.expense(bill(3000, 0), cat("Cleaning Items"), CASH), { item: "13 Oct", fils: 5000 }),
    [
      ["Cleaning Items", 30],
      ["13 Oct", -30],
    ],
  ],
  [
    "A fee of 1,260 received on a day that closed 1,000.00 over, recorded later",
    rule.againstDifference(rule.income(120000, 6000, { key: "fees" }, CASH), { item: "13 Oct", fils: -100000 }),
    [
      ["13 Oct", 1000],
      ["cash", 260],
      ["fees", -1200],
      ["vat_owed", -60],
    ],
  ],
  [
    "A purchase is never set against a surplus",
    rule.againstDifference(rule.move(CASH, BANK, 5000), { item: "13 Oct", fils: -5000 }),
    [
      ["bank", 50],
      ["cash", -50],
    ],
  ],
  [
    "September's salaries, 500.00 of an advance taken back",
    rule.salary(5800000, [{ item: "Ahmed Example", fils: 50000 }], { key: "salaries_to_pay" }),
    [
      ["salary", 58000],
      ["Ahmed Example", -500],
      ["salaries_to_pay", -57500],
    ],
  ],
  [
    "The opening balances",
    rule.opening([
      { at: CASH, fils: 200000 },
      { at: BANK, fils: 15000000 },
      { at: { opens: { key: "deposits_paid", what: "Ejari" } }, fils: 1000000 },
      { at: { opens: { key: "deposits_paid", what: "DEWA" } }, fils: 200000 },
      { at: { key: "vat_reclaim" }, fils: 40000 },
      { at: { opens: { key: "bills", what: "August" } }, fils: -315000 },
      { at: { key: "vat_owed" }, fils: -190000 },
    ]),
    [
      ["cash", 2000],
      ["bank", 150000],
      ["new deposits_paid", 10000],
      ["new deposits_paid", 2000],
      ["vat_reclaim", 400],
      ["new bills", -3150],
      ["vat_owed", -1900],
      ["opening", -159350],
    ],
  ],
];

describe("VAT settled with the government (E7)", () => {
  // September with what the books opened with, and October: the books say 8,289.00 and 3,741.00
  const sep = { owed: 891000, reclaim: 62100 };
  const oct = { owed: 382500, reclaim: 8400 };
  it.each<[string, { owed: number; reclaim: number }[], number, [string, number][]]>([
    ["as the books say, with no difference", [sep], 828900, [["vat_owed", 8910], ["vat_reclaim", -621], ["bank", -8289]]], // prettier-ignore
    ["more than the books say, an expense", [sep], 830000, [["vat_owed", 8910], ["vat_difference", 11], ["vat_reclaim", -621], ["bank", -8300]]], // prettier-ignore
    ["less than the books say, the other way round", [sep, oct], 1200000, [["vat_owed", 12735], ["vat_difference", -30], ["vat_reclaim", -705], ["bank", -12000]]], // prettier-ignore
    ["a refund lower than the books say", [{ owed: 5000, reclaim: 10000 }], -4800, [["vat_owed", 50], ["vat_difference", 2], ["vat_reclaim", -100], ["bank", 48]]], // prettier-ignore
  ])("%s", (_, months, paid, expected) => {
    const lines = rule.settleVat(months, paid, BANK);
    expect(read(lines)).toEqual(expected);
    expect(lines.reduce((sum, l) => sum + l.fils, 0)).toBe(0);
  });
});

describe("posting rules, with the wireframe's figures", () => {
  it.each(FORMS)("%s", (_, lines, expected) => {
    expect(read(lines)).toEqual(expected);
    expect(lines!.reduce((sum, l) => sum + l.fils, 0)).toBe(0);
  });
  it("the opposite of an entry turns every line round", () => {
    expect(rule.opposite([{ item: "a", fils: 5 }, { item: "b", fils: -5 }])).toEqual([{ item: "a", fils: -5 }, { item: "b", fils: 5 }]); // prettier-ignore
  });
  it("takes no more than is owed, and no arrived amount above the payments", () => {
    expect(rule.payOff([{ item: "a", fils: 100 }], 101, BANK)).toBeNull();
    expect(rule.payOff([], 1, BANK)).toBeNull();
    expect(rule.settle([{ item: "a", fils: 100 }], 101, BANK)).toBeNull();
  });
  it("a bill's net is what leaves the account, its cost what the category counts", () => {
    expect(rule.billTotals(bill(100000, 5000, 5000, 1000))).toEqual({ net: 101000, cost: 96000 });
  });
});

describe("typed amounts", () => {
  it.each([
    ["1,000.00", 100000],
    ["50", 5000],
    [" 50.5 ", 5050],
    ["0.05", 5],
    ["1.15", 115], // 1.15 * 100 is 114.99999999999999 in a float
    ["0", 0],
    ["99,999,999.99", 9999999999],
  ])("%s", (text, fils) => expect(filsFrom(text)).toBe(fils));
  it.each(["", " ", "-5", "1.234", "1.", ".5", "abc", "1e3", "5 0", "100000000", "1,00,0"])("refuses '%s'", (text) =>
    expect(filsFrom(text)).toBeNull(),
  );
  it("VAT is 5%, halves of a fils up", () => {
    expect([100000, 10, 9, 30].map(vatOf)).toEqual([5000, 1, 0, 2]);
  });
  it("typed before VAT or as the total, the other one follows, and both come to the total typed (E1)", () => {
    expect(withTick({ beforeVat: 1_000_00 }, true)).toEqual({ beforeVat: 1_000_00, vat: 50_00 });
    expect(withTick({ total: 1_050_00 }, true)).toEqual({ beforeVat: 1_000_00, vat: 50_00 });
    // 100.00 does not divide by 1.05: 95.238… is 95.24, and the VAT is the rest
    expect(withTick({ total: 100_00 }, true)).toEqual({ beforeVat: 95_24, vat: 4_76 });
    for (let total = 1; total < 500; total++) {
      const { beforeVat, vat } = withTick({ total }, true);
      expect(beforeVat + vat).toBe(total);
      expect(Math.abs(vat - vatOf(beforeVat))).toBeLessThanOrEqual(1);
    }
  });
  it("without the tick there is no VAT, and one corrected to match the bill stands", () => {
    expect([withTick({ beforeVat: 500 }, false, 9), withTick({ total: 500 }, false)]).toEqual([
      { beforeVat: 500, vat: 0 },
      { beforeVat: 500, vat: 0 },
    ]);
    expect(withTick({ beforeVat: 1_000_00 }, true, 49_99)).toEqual({ beforeVat: 1_000_00, vat: 49_99 });
    expect(withTick({ total: 1_050_00 }, true, 49_99)).toEqual({ beforeVat: 1_000_01, vat: 49_99 });
    expect(withTick({ total: 10 }, true, 11).beforeVat).toBe(0);
  });
});

describe("the day an entry counts on", () => {
  it("its own day while that is open", () => {
    expect(countsOn("2027-10-13", "2027-10-14", null)).toEqual({ date: "2027-10-13", late: false });
    expect(countsOn("2027-10-13", "2027-10-14", "2027-10-12")).toEqual({ date: "2027-10-13", late: false });
  });
  it("today once its day is closed, and the next day when today is closed too", () => {
    expect(countsOn("2027-09-30", "2027-10-14", "2027-10-12")).toEqual({ date: "2027-10-14", late: true });
    expect(countsOn("2027-10-14", "2027-10-14", "2027-10-14")).toEqual({ date: "2027-10-15", late: true });
    expect(countsOn("2027-10-31", "2027-10-31", "2027-10-31")).toEqual({ date: "2027-11-01", late: true });
  });
  it("the financial year starts on 1 April, or in the month Setup says", () => {
    expect(["2027-09", "2027-12", "2028-02"].map((m) => [monthEnd(m), nextMonth(m)])).toEqual([
      ["2027-09-30", "2027-10"],
      ["2027-12-31", "2028-01"],
      ["2028-02-29", "2028-03"],
    ]);
    expect(daysBetween("2027-09-01", "2027-09-30")).toBe(30);
    expect(["2027-10-14", "2028-03-31", "2028-04-01"].map((d) => yearStart(d))).toEqual([
      "2027-04-01",
      "2027-04-01",
      "2028-04-01",
    ]);
    expect(["2027-08-31", "2027-09-01"].map((d) => yearStart(d, 9))).toEqual(["2026-09-01", "2027-09-01"]);
    expect(yearStart("2027-10-14", 1)).toBe("2027-01-01");
    expect(nextDay("2028-02-28")).toBe("2028-02-29");
  });
});
