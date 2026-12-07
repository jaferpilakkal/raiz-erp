import { describe, expect, it } from "vitest";
import {
  MONTHS_OF_TERM,
  afterMonth,
  allocate,
  chargedLabel,
  vatSplit,
  isDue,
  joinTicks,
  monthFigures,
  monthIndexOf,
  monthSplit,
  monthsLabel,
  moveJoin,
  termOf,
  termState,
} from "../terms";

// requirements P2.3, F0: Term 1 April–June, Term 2 September–December, Term 3 January–March. A date belongs to the
// term it falls in, July and August to Term 2, dates before the year starts to Term 1 (plan M10, "termOf").
describe("termOf: the term of a date in an academic year that starts on 1 April", () => {
  it.each([
    ["2027-03-15", 1],
    ["2027-04-01", 1],
    ["2027-06-30", 1],
    ["2027-07-01", 2],
    ["2027-08-31", 2],
    ["2027-12-31", 2],
    ["2028-01-01", 3],
    ["2028-03-31", 3],
  ] as const)("%s → Term %i", (date, term) => {
    expect(termOf(date, "2027-04-01")).toBe(term);
  });
  it("follows the year it is given", () => {
    expect(termOf("2028-06-30", "2028-04-01")).toBe(1);
    expect(termOf("2028-06-30", "2027-04-01")).toBe(3);
  });
});

describe("MONTHS_OF_TERM: bit 0 = April … bit 9 = March (data-model §10)", () => {
  it("lists each term's billable months", () => {
    expect(MONTHS_OF_TERM).toEqual({ 1: [0, 1, 2], 2: [3, 4, 5, 6], 3: [7, 8, 9] });
  });
});

describe("monthsLabel: a month mask in words (ADR-038)", () => {
  it("names the whole year, single months and runs, July and August not counted as a gap", () => {
    expect(monthsLabel(1023)).toBe("10 months");
    expect(monthsLabel(0b1111111000)).toBe("Sep–Mar");
    expect(monthsLabel(0b0000001100)).toBe("Jun–Sep");
    expect(monthsLabel(0b1000000101)).toBe("Apr, Jun, Mar");
    expect(monthsLabel(0)).toBe("no months");
  });
  it("chargedLabel says how a line is charged", () => {
    expect(chargedLabel({ basis: "termly", months: 1023 })).toBe("3 terms");
    expect(chargedLabel({ basis: "one_time", months: 1023, term: 2 })).toBe("One-time, Term 2");
    expect(chargedLabel({ basis: "monthly", months: 0b1111111000 })).toBe("Monthly, Sep–Mar");
    expect(chargedLabel({ basis: "monthly" })).toBe("Monthly, 10 months");
    expect(chargedLabel({ basis: "one_time" })).toBe("One-time, Term 1");
  });
});

describe("monthSplit: whole dirhams over n months, earlier months take the extra dirham", () => {
  it.each([
    [1577, 3, [526, 526, 525]],
    [2102, 4, [526, 526, 525, 525]],
    [1576, 3, [526, 525, 525]],
    [0, 3, [0, 0, 0]],
  ] as const)("%i over %i", (amount, n, shares) => {
    const out = monthSplit(amount, n);
    expect(out).toEqual(shares);
    expect(out.reduce((a, b) => a + b, 0)).toBe(amount);
  });
});

describe("joinTicks: the months a date joins in (plan M11, decision 5)", () => {
  it.each([
    ["2027-03-20", 1023, 1],
    ["2027-04-15", 1023, 1],
    ["2027-05-03", 1022, 1],
    ["2027-07-10", 1016, 2],
    ["2027-08-31", 1016, 2],
    ["2027-10-01", 1008, 2],
    ["2028-02-01", 768, 3],
  ] as const)("%s → mask %i, Term %i", (date, mask, term) => {
    expect(joinTicks(date, "2027-04-01")).toEqual({ mask, term });
  });
});

describe("isDue: a term is due from its first day", () => {
  it.each([
    [1, "2027-04-01", "2027-03-31"],
    [2, "2027-09-01", "2027-08-31"],
    [3, "2028-01-01", "2027-12-31"],
  ] as const)("Term %i", (term, first, before) => {
    expect(isDue(term, first, "2027-04-01")).toBe(true);
    expect(isDue(term, before, "2027-04-01")).toBe(false);
  });
});

describe("termState (plan M11, decision 12)", () => {
  it.each([
    [0, 0, true, "—"],
    [0, 0, false, "—"],
    [0, 1950, false, "Overpaid"], // a term a withdrawal emptied after it was paid (Codex on #68)
    [0, 1950, true, "Overpaid"],
    [100, 0, false, "Not due"],
    [100, 0, true, "Unpaid"],
    [100, 40, true, "Part paid"],
    [100, 100, true, "Paid"],
    [100, 120, true, "Overpaid"],
    // Q23 A: paid before the term is due
    [100, 40, false, "Part paid"],
    [100, 100, false, "Paid"],
    [100, 120, false, "Overpaid"],
  ] as const)("total %i paid %i due %s → %s", (total, paid, due, state) => {
    expect(termState(total, paid, due)).toBe(state);
  });
});

describe("monthFigures", () => {
  const terms: [number, number, number] = [1577, 2102, 1576];
  it("tuition shows each term's shares, null for unticked months", () => {
    const all = monthFigures({ basis: "termly", months: 1023, amount: 5255 }, terms);
    expect(all).toEqual([526, 526, 525, 526, 526, 525, 525, 526, 525, 525]);
    // October joiner: April to September unticked
    const joined = monthFigures({ basis: "termly", months: (1023 >> 4) << 4, amount: 5255 }, terms);
    expect(joined.slice(0, 4)).toEqual([null, null, null, null]);
    expect(joined[4]).toBe(526);
  });
  it("a monthly line shows its amount in ticked months; a one-time line none", () => {
    expect(monthFigures({ basis: "monthly", months: 1023 & ~(1 << 6), amount: 330 }, terms)).toEqual([
      330,
      330,
      330,
      330,
      330,
      330,
      null,
      330,
      330,
      330,
    ]);
    expect(monthFigures({ basis: "one_time", months: 1023, amount: 600 }, terms).every((m) => m === null)).toBe(true);
  });
});

describe("allocate: a payment fills Term 1, then 2, then 3, each up to what it owes (plan M12, decision 4)", () => {
  it.each([
    [1622, [0, 1622, 2716], [0, 1622, 0]],
    [3000, [0, 1622, 2716], [0, 1622, 1378]],
    [500, [1000, 1000, 1000], [500, 0, 0]],
    [4338, [0, 1622, 2716], [0, 1622, 2716]],
  ] as const)("%i against %j", (amount, owed, want) => {
    expect(allocate(amount, [...owed] as [number, number, number])).toEqual(want);
  });

  it("never gives a term more than it owes and always adds up to the amount", () => {
    for (let a = 1; a <= 60; a += 7) {
      for (const owed of [
        [10, 20, 30],
        [0, 5, 100],
        [25, 0, 40],
      ] as [number, number, number][]) {
        if (a > owed[0] + owed[1] + owed[2]) continue;
        const got = allocate(a, owed);
        expect(got.reduce((x, y) => x + y, 0)).toBe(a);
        got.forEach((g, i) => expect(g).toBeLessThanOrEqual(owed[i]!));
      }
    }
  });

  it("refuses more than all three terms owe", () => {
    expect(() => allocate(4339, [0, 1622, 2716])).toThrow();
  });
});

describe("vatSplit: 5% VAT inside a VAT-inclusive amount, in integer fils (ADR-025)", () => {
  it.each([
    [960, 91429, 4571],
    [1292, 123048, 6152],
    [760, 72381, 3619],
    [1622, 154476, 7724],
    [1, 95, 5],
  ])("%i", (amount, beforeVatFils, vatFils) => {
    expect(vatSplit(amount)).toEqual({ beforeVatFils, vatFils });
  });

  it("always adds up to the amount in fils", () => {
    for (let a = 1; a <= 3000; a++) {
      const { beforeVatFils, vatFils } = vatSplit(a);
      expect(beforeVatFils + vatFils).toBe(a * 100);
    }
  });

  it.each([0, -5, 1.5, NaN])("refuses %s", (a) => {
    expect(() => vatSplit(a)).toThrow();
  });
});

describe("afterMonth: the months after a month cleared (plan M13, decision 13)", () => {
  it.each([
    [1023, 5, 63], // effective in November: Apr–Nov kept, Dec–Mar cleared
    [1023, -1, 0], // before April: all cleared
    [1023, 9, 1023], // March: unchanged
    [0b1111101111, 5, 0b0000101111], // a hand untick before the month stays
  ] as const)("mask %i after index %i → %i", (mask, i, out) => {
    expect(afterMonth(mask, i)).toBe(out);
  });
});

describe("moveJoin: ticks follow a moved join month (plan M13, decision 11)", () => {
  it("later: months before the new join are unticked", () => {
    expect(moveJoin(1023, 0, 3)).toBe(0b1111111000);
  });
  it("earlier: months only unticked by the old join are ticked", () => {
    expect(moveJoin(0b1111111000, 3, 0)).toBe(1023);
  });
  it("kept: nothing moves", () => {
    expect(moveJoin(0b1111101000, 3, 3)).toBe(0b1111101000);
  });
  it("a hand untick after the join month is kept, moving earlier or later", () => {
    const december = 1023 & ~(1 << 6);
    expect(moveJoin(december, 0, 3)).toBe(0b1110111000);
    expect(moveJoin(december & 0b1111111000, 3, 0)).toBe(december);
  });
});

describe("monthIndexOf: a withdrawal's last charged month (plan M13, decision 10)", () => {
  it.each([
    ["2027-03-31", -1], // before the year
    ["2027-04-01", 0],
    ["2027-06-30", 2],
    ["2027-07-15", 2], // July and August are not billed: June stays the last month
    ["2027-08-31", 2],
    ["2027-09-01", 3],
    ["2027-11-15", 5],
    ["2027-12-31", 6],
    ["2028-01-10", 7],
    ["2028-03-31", 9],
    ["2028-04-01", 9], // after March: none unticked
  ] as const)("%s → %i", (date, i) => {
    expect(monthIndexOf(date, "2027-04-01")).toBe(i);
  });
});
