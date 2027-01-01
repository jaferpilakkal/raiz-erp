import { describe, expect, it } from "vitest";
import {
  amountLabel,
  allocate,
  billedLabel,
  EVERY_MONTH,
  keptTicks,
  monthColumns,
  moveMonths,
  termMonthsOf,
  termSpan,
  paidAhead,
  chargedLabel,
  vatSplit,
  isDue,
  lineByTerm,
  joinTicks,
  monthAt,
  monthFigures,
  monthName,
  monthOf,
  monthRuns,
  monthSplit,
  monthsLabel,
  monthsTo,
  moveJoin,
  owedThroughMonth,
  termOf,
  termStart,
  termState,
  type FeeYear,
} from "../terms";
import { computeFeePlan } from "../index";
import type { FeeInput } from "../types";
import { aisha, aprilYear, daniel, hannah, lcGrade7, septemberYear, ten, tenSlots } from "../../../tests/factories";

/** From 15 March: the first and the last calendar month are both March; Term 1 is billed from April. */
const midMarch: FeeYear = { startDate: "2027-03-15", termMonths: [0b1110, 0b1111 << 6, 0b111 << 10] };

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
    expect(termOf(date, aprilYear)).toBe(term);
  });
  it("follows the year it is given", () => {
    expect(termOf("2028-06-30", { ...aprilYear, startDate: "2028-04-01" })).toBe(1);
    expect(termOf("2028-06-30", aprilYear)).toBe(3);
  });
  it.each([
    ["2027-08-20", 1],
    ["2027-12-31", 1],
    ["2028-01-01", 2],
    ["2028-03-31", 2],
    ["2028-04-01", 3],
    ["2028-06-30", 3],
  ] as const)("a September to June year: %s → Term %i", (date, term) => {
    expect(termOf(date, septemberYear)).toBe(term);
  });
});

describe("a month is its place in the year (ADR-050)", () => {
  it("bit 0 is the calendar month of the first day", () => {
    expect(
      ["2027-03-31", "2027-04-01", "2027-07-15", "2028-03", "2028-04"].map((d) => monthOf(d, "2027-04-01")),
    ).toEqual([-1, 0, 3, 11, 12]);
    expect([monthAt(0, "2027-04-01"), monthAt(8, "2027-04-01"), monthAt(9, "2027-04-01")]).toEqual([
      "2027-04",
      "2027-12",
      "2028-01",
    ]);
  });
  it("names a month; once the names repeat they say their year", () => {
    expect([monthName(0, "2027-04-01"), monthName(5, "2027-04-01", true)]).toEqual(["April", "Sep"]);
    expect([monthName(0, "2027-03-15", true), monthName(12, "2027-03-15", true)]).toEqual(["Mar", "Mar 2028"]);
  });
});

describe("monthsLabel: a month mask in words (ADR-038)", () => {
  it("names the whole year, single months and runs, July and August not counted as a gap", () => {
    const label = (mask: number) => monthsLabel(ten(mask), aprilYear);
    expect(label(1023)).toBe("10 months");
    expect(label(0b1111111000)).toBe("Sep–Mar");
    expect(label(0b0000001100)).toBe("Jun–Sep");
    expect(label(0b1000000101)).toBe("Apr, Jun, Mar");
    expect(label(0)).toBe("no months");
    expect(monthRuns(ten(1023), aprilYear)).toBe("Apr–Mar");
    expect(monthRuns(septemberYear.termMonths[1], septemberYear)).toBe("Jan–Mar");
  });
  it("chargedLabel says how a line is charged", () => {
    const label = (l: Parameters<typeof chargedLabel>[0]) => chargedLabel(l, aprilYear);
    expect(label({ basis: "termly", months: ten(1023) })).toBe("3 terms");
    expect(label({ basis: "one_time", months: ten(1023), term: 2 })).toBe("One-time, Term 2");
    expect(label({ basis: "monthly", months: ten(0b1111111000) })).toBe("Monthly, Sep–Mar");
    expect(label({ basis: "monthly" })).toBe("Monthly, 10 months");
    expect(label({ basis: "one_time" })).toBe("One-time, Term 1");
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
    expect(joinTicks(date, aprilYear)).toEqual({ mask: ten(mask), term });
  });
  it("in a September to June year, one who joins in February keeps February on", () => {
    expect(joinTicks("2028-02-10", septemberYear)).toEqual({ mask: 0b1111100000, term: 2 });
    expect(joinTicks("2027-08-25", septemberYear)).toEqual({ mask: 1023, term: 1 });
  });
  it("after the year nothing is left to tick", () => {
    expect(joinTicks("2031-04-01", aprilYear)).toEqual({ mask: 0, term: 3 });
  });
});

describe("isDue: a term is due from its first day", () => {
  it.each([
    [1, "2027-04-01", "2027-03-31"],
    [2, "2027-09-01", "2027-08-31"],
    [3, "2028-01-01", "2027-12-31"],
  ] as const)("Term %i", (term, first, before) => {
    expect(termStart(term, aprilYear)).toBe(first);
    expect(isDue(term, first, aprilYear)).toBe(true);
    expect(isDue(term, before, aprilYear)).toBe(false);
  });
  it("is the first of the term's first billed month, or the year's first day when that is later", () => {
    expect(([1, 2, 3] as const).map((t) => termStart(t, septemberYear))).toEqual([
      "2027-09-01",
      "2028-01-01",
      "2028-04-01",
    ]);
    expect(termStart(1, midMarch)).toBe("2027-04-01");
    expect(termStart(1, { ...midMarch, termMonths: [0b1111, midMarch.termMonths[1], midMarch.termMonths[2]] })).toBe(
      "2027-03-15",
    );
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
  const plan = { year: aprilYear, tuition: { ...computeFeePlan(aisha).tuition } };
  it("tuition shows each term's shares, null for unticked months", () => {
    const all = monthFigures({ basis: "termly", months: ten(1023), amount: 5255 }, plan);
    expect(all).toEqual(tenSlots([526, 526, 525, 526, 526, 525, 525, 526, 525, 525]));
    // October joiner: April to September unticked
    const joined = monthFigures({ basis: "termly", months: ten((1023 >> 4) << 4), amount: 5255 }, plan);
    expect(joined.slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(joined[6]).toBe(526);
  });
  it("a monthly line shows its amount in ticked months; a one-time line none", () => {
    expect(monthFigures({ basis: "monthly", months: ten(1023 & ~(1 << 6)), amount: 330 }, plan)).toEqual(
      tenSlots([330, 330, 330, 330, 330, 330, null, 330, 330, 330]),
    );
    expect(monthFigures({ basis: "one_time", months: ten(1023), amount: 600 }, plan).every((m) => m === null)).toBe(
      true,
    );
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

describe("paidAhead: what of a payment lands on terms not yet due (P2.5: above Pending asks first; Q32 B)", () => {
  const owed: [number, number, number] = [1000, 1622, 2716];
  const term1Due: [boolean, boolean, boolean] = [true, false, false];
  it.each([
    [1000, term1Due, []], // exactly what is due: nothing goes ahead
    [400, term1Due, []],
    [1500, term1Due, [{ term: 2, amount: 500 }]],
    [
      3000,
      term1Due,
      [
        { term: 2, amount: 1622 },
        { term: 3, amount: 378 },
      ],
    ],
    [2622, [true, true, false], []],
    [2700, [true, true, false], [{ term: 3, amount: 78 }]],
    // before the year starts nothing is due: the first term that still owes is not asked about (Q32 B)
    [1000, [false, false, false], []],
    [1200, [false, false, false], [{ term: 2, amount: 200 }]],
  ] as const)("%i with due %j", (amount, due, want) => {
    expect(paidAhead(allocate(amount, owed), [...due] as [boolean, boolean, boolean])).toEqual(want);
  });

  it("before the year starts, with Term 1 already paid, Term 2 is the first that still owes", () => {
    const none: [boolean, boolean, boolean] = [false, false, false];
    expect(paidAhead(allocate(1622, [0, 1622, 2716]), none)).toEqual([]);
    expect(paidAhead(allocate(2000, [0, 1622, 2716]), none)).toEqual([{ term: 3, amount: 378 }]);
  });

  it("goes ahead exactly when the amount is above what the due terms owe", () => {
    for (const due of [[false, false, false], term1Due, [true, true, false], [true, true, true]] as const) {
      // nothing due: the first term that still owes counts as due (Q32 B)
      const pending = (due as readonly boolean[]).includes(true)
        ? owed.reduce((sum, o, i) => sum + (due[i] ? o : 0), 0)
        : owed[0];
      for (let a = 1; a <= 5338; a += 97) {
        const ahead = paidAhead(allocate(a, owed), [...due] as [boolean, boolean, boolean]);
        expect(ahead.length > 0).toBe(a > pending);
        expect(ahead.reduce((sum, x) => sum + x.amount, 0)).toBe(Math.max(a - pending, 0));
      }
    }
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

describe("monthsTo: what a withdrawal keeps (plan M13, decisions 10 and 13)", () => {
  it.each([
    ["2027-03-31", 0], // before the year
    ["2027-04-01", 1],
    ["2027-06-30", 0b111],
    ["2027-07-15", 0b111], // July and August are not billed: June stays the last month
    ["2027-08-31", 0b111],
    ["2027-09-01", 0b1111],
    ["2027-11-15", 63],
    ["2027-12-31", 0b1111111],
    ["2028-01-10", 0b11111111],
    ["2028-03-31", 1023],
    ["2028-04-01", 1023], // after March: none unticked
    ["2040-01-01", 1023],
  ] as const)("%s → %i", (date, kept) => {
    expect(ten(1023) & monthsTo(date, "2027-04-01")).toBe(ten(kept));
  });
  it("a hand untick before the month stays", () => {
    expect(ten(0b1111101111) & monthsTo("2027-11-15", "2027-04-01")).toBe(ten(0b0000101111));
  });
  it("a day before the first one is before the year, in the same month too", () => {
    expect(monthsTo("2027-03-14", "2027-03-15")).toBe(0);
    expect(monthsTo("2027-03-15", "2027-03-15")).toBe(1);
  });
});

describe("moveJoin: ticks follow a moved join month (plan M13, decision 11)", () => {
  const [april, september] = [0, 5];
  const move = (mask: number, a: number, b: number) => moveJoin(ten(mask), a, b, ten(1023));
  it("later: months before the new join are unticked", () => {
    expect(move(1023, april, september)).toBe(ten(0b1111111000));
  });
  it("earlier: months only unticked by the old join are ticked", () => {
    expect(move(0b1111111000, september, april)).toBe(ten(1023));
  });
  it("kept: nothing moves", () => {
    expect(move(0b1111101000, september, september)).toBe(ten(0b1111101000));
  });
  it("a hand untick after the join month is kept, moving earlier or later", () => {
    const december = 1023 & ~(1 << 6);
    expect(move(december, april, september)).toBe(ten(0b1110111000));
    expect(move(december & 0b1111111000, september, april)).toBe(ten(december));
  });
});

// ADR-041 (the owner, 8 Dec 2026): fees stay due by term; a month's figure is what a monthly payer should have paid
// up to and including that month. One-time fees count in their term's first month.
describe("lineByTerm: a line's part of each term", () => {
  it.each(Object.entries({ aisha, daniel, hannah }))("adds up to the three terms: %s", (_, input) => {
    const plan = computeFeePlan(input);
    const parts = plan.lines.map((l) => lineByTerm(l, plan));
    expect([0, 1, 2].map((t) => parts.reduce((sum, p) => sum + p[t]!, 0))).toEqual(plan.terms);
    expect(parts.map((p) => p[0] + p[1] + p[2])).toEqual(plan.lines.map((l) => l.annual));
  });
});

describe("owedThroughMonth: what each term owes up to a month (ADR-041)", () => {
  /** Through the nth billed month, as the sheet counts them: 1 = April … 10 = March. */
  const through = (input: FeeInput, month: number, terms?: [number, number, number]) => {
    const plan = computeFeePlan(input);
    return owedThroughMonth({ ...plan, terms: terms ?? plan.terms }, month > 3 ? month + 1 : month - 1);
  };
  const goldens: [string, FeeInput][] = [
    ["Aisha", aisha],
    ["Daniel", daniel],
    ["Hannah", hannah],
  ];

  it.each(goldens)("%s: June, December and March equal the term figures", (_, input) => {
    const [t1, t2, t3] = computeFeePlan(input).terms;
    expect(through(input, 3)).toEqual([t1, 0, 0]);
    expect(through(input, 7)).toEqual([t1, t2, 0]);
    expect(through(input, 10)).toEqual([t1, t2, t3]);
  });

  it.each(goldens)("%s: a term's months add up to its total", (_, input) => {
    const plan = computeFeePlan(input);
    for (const [t, last] of [3, 7, 10].entries()) {
      // the month before a term's last: the total less the last month's own figures (the cap plays no part)
      const bit = last > 3 ? last + 1 : last - 1;
      const lastMonth = plan.lines.reduce((s, l) => s + (monthFigures(l, plan)[bit] ?? 0), 0);
      expect(through(input, last - 1)[t]).toBe(plan.terms[t]! - lastMonth);
    }
    // month by month the year's figure never falls and ends on the year's total
    const byMonth = Array.from({ length: 10 }, (_, i) => through(input, i + 1).reduce((a, b) => a + b, 0));
    expect([...byMonth].sort((a, b) => a - b)).toEqual(byMonth);
    expect(byMonth.at(-1)).toBe(plan.totals.year);
  });

  it("Aisha month by month: one-time fees in April, then tuition shares and the monthly fees", () => {
    // Term 1 3,317 = one-time 600 + tuition 1,577 (526, 526, 525) + monthly 380 × 3
    expect(through(aisha, 1)).toEqual([600 + 526 + 380, 0, 0]);
    expect(through(aisha, 2)).toEqual([600 + 1052 + 760, 0, 0]);
    // Term 2 3,622 = tuition 2,102 (526, 526, 525, 525) + monthly 380 × 4
    expect(through(aisha, 4)).toEqual([3317, 526 + 380, 0]);
    expect(through(aisha, 5)).toEqual([3317, 1052 + 760, 0]);
    expect(through(aisha, 8)).toEqual([3317, 3622, 526 + 380]);
  });

  it("a joiner in October owes nothing for April to September: one-time fees wait for the first billed month", () => {
    const { mask, term } = joinTicks("2027-10-10", aprilYear);
    const input: FeeInput = {
      ...hannah,
      diff: { months: { tuition: mask }, terms: Object.fromEntries(lcGrade7.feeTypes.map((f) => [f.key, term])) },
    };
    const plan = computeFeePlan(input);
    expect(plan.terms[0]).toBe(0);
    for (const m of [1, 2, 3, 4]) expect(through(input, m)).toEqual([0, 0, 0]); // April to September
    // October: the one-time fees (moved to Term 2 by the join) and October's tuition share, 630 of the 2,520
    expect(through(input, 5)).toEqual([0, 950 + 630, 0]);
    expect(through(input, 7)).toEqual([0, plan.terms[1], 0]);
  });

  it("a one-time fee of Term 2 counts from September, not before", () => {
    const input: FeeInput = {
      ...hannah,
      diff: { added: [{ key: "trip", label: "Field trip", basis: "one_time", amount: 150 }], terms: { trip: 2 } },
    };
    const plain = computeFeePlan(hannah);
    expect(through(input, 3)).toEqual([plain.terms[0], 0, 0]);
    expect(through(input, 4)[1]).toBe(through(hannah, 4)[1] + 150);
  });

  it("never more than a term's total as it stands: a withdrawal's emptied term owes nothing", () => {
    const [t1] = computeFeePlan(aisha).terms;
    expect(through(aisha, 5, [t1, 0, 0])).toEqual([t1, 0, 0]);
    expect(through(aisha, 2, [1000, 0, 0])).toEqual([1000, 0, 0]);
  });

  it("amountLabel names the column: Pending, or Due to the month", () => {
    expect([amountLabel(), amountLabel("2027-04"), amountLabel("2027-10"), amountLabel("2028-03")]).toEqual([
      "Pending",
      "Due to Apr",
      "Due to Oct",
      "Due to Mar",
    ]);
  });

  it("July and August owe what June did; before the year nothing, after it everything", () => {
    const plan = computeFeePlan(aisha);
    const [t1, t2, t3] = plan.terms;
    for (const bit of [2, 3, 4]) expect(owedThroughMonth(plan, bit)).toEqual([t1, 0, 0]);
    expect(owedThroughMonth(plan, -1)).toEqual([0, 0, 0]);
    expect(owedThroughMonth(plan, 12)).toEqual([t1, t2, t3]);
  });
});

describe("a year's months on the screens (ADR-050)", () => {
  const months = (n: number, first: string) => Array.from({ length: n }, (_, b) => monthAt(b, first));
  const TODAY = months(12, "2027-04-01").filter((m) => m !== "2027-07" && m !== "2027-08");

  it("termMonthsOf reads the form: the ticked months, and the ones Terms 2 and 3 start in", () => {
    expect(termMonthsOf("2027-04-01", TODAY, "2027-09", "2028-01")).toEqual(aprilYear.termMonths);
    const september = months(10, "2027-09-01");
    expect(termMonthsOf("2027-09-01", september, "2028-01", "2028-04")).toEqual(septemberYear.termMonths);
    expect(termMonthsOf("2027-03-15", TODAY, "2027-09", "2028-01")).toEqual(midMarch.termMonths);
  });
  it.each([
    ["no start chosen", TODAY, null, "2028-01"],
    ["a start that is not billed", TODAY, "2027-07", "2028-01"],
    ["Term 2 from the first month", TODAY, "2027-04", "2028-01"],
    ["Term 3 before Term 2", TODAY, "2028-01", "2027-09"],
  ] as const)("termMonthsOf refuses %s", (_, billed, term2, term3) => {
    expect(termMonthsOf("2027-04-01", [...billed], term2, term3)).toBeNull();
  });
  it("termMonthsOf never counts a month before the first day's", () => {
    expect(termMonthsOf("2027-04-01", ["2027-03", ...TODAY], "2027-09", "2028-01")).toEqual(aprilYear.termMonths);
  });

  it("billedLabel breaks at a month that is not billed; monthColumns gives each term its span", () => {
    expect(billedLabel(aprilYear)).toBe("10 · Apr–Jun, Sep–Mar");
    expect(billedLabel(septemberYear)).toBe("10 · Sep–Jun");
    const columns = monthColumns(aprilYear);
    expect(columns.map((c) => c.name).join(" ")).toBe("Apr May Jun Sep Oct Nov Dec Jan Feb Mar");
    expect(columns.map((c) => c.span)).toEqual([3, 0, 0, 4, 0, 0, 0, 3, 0, 0]);
    expect(columns[3]).toEqual({ bit: 5, name: "Sep", term: 2, span: 4 });
  });

  it("keptTicks keeps all of them as every month, and drops a month the year does not bill", () => {
    expect(keptTicks(ten(1023), aprilYear)).toBe(EVERY_MONTH);
    expect(keptTicks(ten(1022) | (1 << 3), aprilYear)).toBe(ten(1022));
    expect(keptTicks(0, aprilYear)).toBe(0);
  });

  it("moveMonths: the same months when the first day moves, the same names in another year", () => {
    const sepNov = 0b111 << 5;
    expect(moveMonths(sepNov, aprilYear, midMarch)).toBe(0b111 << 6);
    expect(moveMonths(sepNov, aprilYear, { ...aprilYear, startDate: "2028-04-01" })).toBe(sepNov);
    expect(moveMonths(sepNov, aprilYear, septemberYear)).toBe(0b111);
    // a year that now bills March 2027 too: a fee of January to March 2028 stays those three
    const fromMarch: FeeYear = { startDate: "2027-03-01", termMonths: [0b1111, 0b1111 << 6, 0b111 << 10] };
    expect(moveMonths(0b111 << 9, aprilYear, fromMarch)).toBe(0b111 << 10);
    expect(moveMonths(EVERY_MONTH, aprilYear, septemberYear)).toBe(EVERY_MONTH);
  });
});

describe("the days of a term", () => {
  const april = {
    startDate: "2026-04-01",
    endDate: "2027-03-31",
    termMonths: [7, 480, 3584] as [number, number, number],
  };
  const september = { startDate: "2026-09-07", endDate: "2027-06-30", termMonths: [15, 112, 896] as [number, number, number] }; // prettier-ignore

  it("are those `termOf` counts to it, each day to one term", () => {
    expect(termSpan(2, april)).toEqual({ from: "2026-07-01", to: "2026-12-31" }); // July and August are in Term 2
    expect(termSpan(3, september)).toEqual({ from: "2027-04-01", to: "2027-06-30" });
    for (const year of [april, september]) {
      const spans = ([1, 2, 3] as const).map((t) => termSpan(t, year));
      expect([spans[0]!.from, spans[2]!.to]).toEqual([year.startDate, year.endDate]);
      for (let d = Date.parse(year.startDate); d <= Date.parse(year.endDate); d += 86_400_000) {
        const day = new Date(d).toISOString().slice(0, 10);
        expect(spans.findIndex((s) => s.from <= day && day <= s.to) + 1).toBe(termOf(day, year));
      }
    }
  });
});
