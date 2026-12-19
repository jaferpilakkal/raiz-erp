import { describe, expect, it } from "vitest";
import { computeFeePlan, discountLabel, tuitionBreakdown } from "../index";
import { monthFigures } from "../terms";
import type { Discount, FeeInput } from "../types";
import {
  aisha,
  aprilYear,
  daniel,
  hannah,
  lcGrade7,
  septemberYear,
  sibling,
  ten,
  tenSlots,
} from "../../../tests/factories";

const officer = (name: string, percent: number, flat: number): Discount => ({ kind: "officer", name, percent, flat });
const letter = (input: FeeInput) => computeFeePlan(input).letter.map((l) => `${l.label}: ${l.value}`);

describe("tuition goldens (data-model §7, FEE QUOTATIONS sheet)", () => {
  const cases: [string, number, Discount[], number, [number, number, number]][] = [
    ["G1–6 new", 6500, [], 6500, [1950, 2600, 1950]],
    ["G1–6 new + sibling", 6500, [sibling], 5850, [1755, 2340, 1755]],
    ["G7–9 new", 6800, [], 6800, [2040, 2720, 2040]],
    ["G7–9 new + sibling", 6800, [sibling], 6120, [1836, 2448, 1836]],
    ["G7–9 re-registration", 6300, [], 6300, [1890, 2520, 1890]],
    ["G7–9 re-reg + sibling", 6300, [sibling], 5670, [1701, 2268, 1701]],
    [
      "G7 re-reg + sibling 10% + Staff child 5% + AED 100",
      6300,
      [sibling, officer("Staff child", 5, 100)],
      5255,
      [1577, 2102, 1576],
    ],
    ["KG (Raiz Buds) new", 6000, [], 6000, [1800, 2400, 1800]],
  ];
  for (const [name, annual, discounts, net, terms] of cases) {
    it(name, () => {
      const t = tuitionBreakdown(annual, discounts);
      expect(t.net).toBe(net);
      expect(t.terms).toEqual(terms);
    });
  }

  it("works out the combined discount as the wireframe shows it", () => {
    expect(tuitionBreakdown(6300, [sibling, officer("Staff child", 5, 100)])).toEqual({
      annual: 6300,
      totalPercent: 15,
      percentAmount: 945,
      flatAmount: 100,
      net: 5255,
      terms: [1577, 2102, 1576],
    });
  });
});

describe("rounding: whole dirhams, halves up, term 3 takes the remainder", () => {
  it("percent amount rounds a half up and below a half down", () => {
    expect(tuitionBreakdown(6350, [officer("Test", 1, 0)]).percentAmount).toBe(64); // 63.5
    expect(tuitionBreakdown(6349, [officer("Test", 1, 0)]).percentAmount).toBe(63); // 63.49
  });
  it("terms 1 and 2 round to the nearest dirham", () => {
    expect(tuitionBreakdown(5258).terms).toEqual([1577, 2103, 1578]); // 1577.4, 2103.2
    expect(tuitionBreakdown(5254).terms).toEqual([1576, 2102, 1576]); // 1576.2, 2101.6
  });
  it("the three terms always add up to net and are never negative", () => {
    for (let net = 0; net <= 20000; net++) {
      const [t1, t2, t3] = tuitionBreakdown(net).terms;
      if (t1 + t2 + t3 !== net || t3 < 0) expect.fail(`net ${net} split ${t1}/${t2}/${t3}`);
    }
  });
});

describe("whole-plan goldens from the wireframe", () => {
  it("Aisha: GRADE-7 re-reg, uniform 0, robotics 50 × 10, Baniyas, sibling + Staff child = 9,655", () => {
    const plan = computeFeePlan(aisha);
    expect(plan.totals).toEqual({
      oneTime: 600,
      monthlyPerMonth: 380,
      monthlyPerYear: 3800,
      tuition: 5255,
      year: 9655,
    });
    expect(plan.yearly).toEqual([
      { when: "On admission", months: null, tuition: null, monthly: null, total: 600 },
      { when: "Term 1", months: 3, tuition: 1577, monthly: 1140, total: 2717 },
      { when: "Term 2", months: 4, tuition: 2102, monthly: 1520, total: 3622 },
      { when: "Term 3", months: 3, tuition: 1576, monthly: 1140, total: 2716 },
      { when: "Year", months: 10, tuition: 5255, monthly: 3800, total: 9655 },
    ]);
    expect(letter(aisha)).toEqual([
      "Registration fee: 0",
      "Books & activity fee: 600",
      "Uniform fee: 0",
      "Transportation fee / year: 3,300",
      "Robotics club fee / year: 500",
      "Term 1 fee: 1,577",
      "Term 2 fee: 2,102",
      "Term 3 fee: 1,576",
      "Total tuition fee: 5,255",
      "Total fee: 9,655",
      "Sibling discount: 10% on tuition fee",
      "Staff child discount: 5% + AED 100 on tuition fee",
    ]);
    expect(plan.warnings).toEqual([]);
  });

  it("a discount named with its word is not doubled: 'Staff child discount' prints once (UAT finding F4)", () => {
    const lines = computeFeePlan({ ...aisha, discounts: [officer("Staff child discount", 5, 100)] }).letter;
    expect(lines.at(-1)).toEqual({ label: "Staff child discount", value: "5% + AED 100 on tuition fee" });
    expect(discountLabel("Staff child")).toBe("Staff child discount");
    expect(discountLabel("Staff child DISCOUNT ")).toBe("Staff child DISCOUNT");
  });

  it("Aisha's lines: changed amounts keep the standard figure, added lines are flagged", () => {
    const byKey = Object.fromEntries(computeFeePlan(aisha).lines.map((l) => [l.key, l]));
    expect(Object.keys(byKey)).toEqual(["registration", "books", "uniform", "robotics", "transport", "tuition"]);
    expect(byKey.registration).toMatchObject({ amount: 0, standardAmount: 0, overridden: false, annual: 0 });
    expect(byKey.uniform).toMatchObject({ amount: 0, standardAmount: 350, overridden: true, added: false });
    expect(byKey.robotics).toMatchObject({ kind: "fee_type", amount: 50, annual: 500, added: true });
    expect(byKey.transport).toMatchObject({ amount: 330, annual: 3300, area: "Baniyas", label: "Transportation fee" });
    expect(byKey.tuition).toMatchObject({ basis: "termly", amount: 6300, standardAmount: 6300, annual: 5255 });
  });

  it("Daniel: KG-1 new, 200 + 400 + 300 + 6,000 + Al Wathba 3,800 = 10,700", () => {
    expect(computeFeePlan(daniel).totals.year).toBe(10700);
    expect(letter(daniel)).toEqual([
      "Registration fee: 200",
      "Books & activity fee: 400",
      "Uniform fee: 300",
      "Transportation fee / year: 3,800",
      "Term 1 fee: 1,800",
      "Term 2 fee: 2,400",
      "Term 3 fee: 1,800",
      "Total tuition fee: 6,000",
      "Total fee: 10,700",
    ]);
  });

  it("Hannah: GRADE-7 re-reg, no transport, no discount, 0 + 600 + 350 + 6,300 = 7,250", () => {
    const plan = computeFeePlan(hannah);
    expect(plan.totals.year).toBe(7250);
    expect(plan.lines.map((l) => l.key)).toEqual(["registration", "books", "uniform", "tuition"]);
    expect(letter(hannah)).toEqual([
      "Registration fee: 0",
      "Books & activity fee: 600",
      "Uniform fee: 350",
      "Term 1 fee: 1,890",
      "Term 2 fee: 2,520",
      "Term 3 fee: 1,890",
      "Total tuition fee: 6,300",
      "Total fee: 7,250",
    ]);
  });

  it("on admission plus the three terms always equals the year", () => {
    for (const input of [aisha, daniel, hannah]) {
      const rows = computeFeePlan(input).yearly;
      expect(rows.slice(0, 4).reduce((s, r) => s + r.total, 0)).toBe(rows[4].total);
    }
  });
});

describe("discounts", () => {
  it("a discount left at 0% and AED 0 prints nothing", () => {
    expect(letter({ ...hannah, discounts: [officer("Staff child", 0, 0)] })).toEqual(letter(hannah));
  });
  it("a flat-only discount prints the amount", () => {
    expect(letter({ ...hannah, discounts: [officer("Hardship", 0, 1000)] }).at(-1)).toBe(
      "Hardship discount: AED 1,000 on tuition fee",
    );
  });
  it("percents summing over 100 make tuition 0 and warn", () => {
    const plan = computeFeePlan({ ...hannah, discounts: [sibling, officer("Scholarship", 95, 0)] });
    expect(plan.tuition).toMatchObject({ totalPercent: 105, net: 0, terms: [0, 0, 0] });
    expect(plan.totals.year).toBe(950);
    expect(plan.warnings).toEqual(["percent_over_100", "discount_exceeds_tuition"]);
  });
  it("a flat amount larger than tuition makes tuition 0 and warns", () => {
    const plan = computeFeePlan({ ...hannah, discounts: [officer("Scholarship", 0, 7000)] });
    expect(plan.tuition.net).toBe(0);
    expect(plan.warnings).toEqual(["discount_exceeds_tuition"]);
  });
  it("discounts apply to an overridden tuition", () => {
    const line = computeFeePlan({ ...hannah, diff: { overrides: { tuition: 5000 } }, discounts: [sibling] }).lines.at(
      -1,
    );
    expect(line).toMatchObject({ amount: 5000, standardAmount: 6300, overridden: true, annual: 4500 });
  });
});

describe("structure and the student's own changes", () => {
  it("new admissions pay registration and the new tuition rate", () => {
    const plan = computeFeePlan({ year: aprilYear, structure: lcGrade7, admissionType: "new", transport: null });
    expect(plan.lines[0]).toMatchObject({ key: "registration", amount: 200, standardAmount: 200 });
    expect(plan.tuition.annual).toBe(6800);
    expect(plan.totals.year).toBe(7950);
  });
  it("a removed line is absent from lines, totals and the letter", () => {
    const plan = computeFeePlan({ ...hannah, diff: { removed: ["uniform"] } });
    expect(plan.lines.map((l) => l.key)).not.toContain("uniform");
    expect(plan.totals.year).toBe(6900);
    expect(plan.letter.map((l) => l.label)).not.toContain("Uniform fee");
  });
  it("removing transport drops it from the monthly fees", () => {
    const plan = computeFeePlan({ ...aisha, diff: { ...aisha.diff, removed: ["transport"] } });
    expect(plan.totals).toMatchObject({ monthlyPerMonth: 50, year: 6355 });
  });
  it("tuition cannot be removed", () => {
    expect(() => computeFeePlan({ ...hannah, diff: { removed: ["tuition"] } })).toThrow(/tuition/i);
  });
  it("a selected fee type appears only once set for the student", () => {
    expect(computeFeePlan(hannah).lines.map((l) => l.key)).not.toContain("robotics");
  });
  it("changes to lines the structure no longer has are ignored", () => {
    expect(computeFeePlan({ ...hannah, diff: { overrides: { exam: 150 }, removed: ["gone"] } }).totals.year).toBe(7250);
  });
  it("unchanged lines follow a structure change; changed lines keep the student's amount", () => {
    const structure = { ...lcGrade7, feeTypes: lcGrade7.feeTypes.map((f) => ({ ...f, amount: f.amount + 50 })) };
    const byKey = Object.fromEntries(computeFeePlan({ ...aisha, structure }).lines.map((l) => [l.key, l]));
    expect(byKey.books).toMatchObject({ amount: 650, overridden: false });
    expect(byKey.uniform).toMatchObject({ amount: 0, standardAmount: 400, overridden: true });
  });
  it("one-off lines: one-time with the fees on admission, monthly × 10 after transport on the letter", () => {
    const plan = computeFeePlan({
      ...daniel,
      diff: {
        added: [
          { key: "lunch", label: "Lunch fee", basis: "monthly", amount: 120 },
          { key: "trip", label: "School trip fee", basis: "one_time", amount: 250 },
        ],
      },
    });
    expect(plan.lines.find((l) => l.key === "lunch")).toMatchObject({
      kind: "adhoc",
      annual: 1200,
      standardAmount: null,
      added: true,
    });
    expect(plan.totals).toMatchObject({ oneTime: 1150, monthlyPerMonth: 500, year: 10700 + 250 + 1200 });
    expect(plan.letter.slice(0, 6).map((l) => l.label)).toEqual([
      "Registration fee",
      "Books & activity fee",
      "Uniform fee",
      "School trip fee",
      "Transportation fee / year",
      "Lunch fee / year",
    ]);
  });
  it("two lines with the same key are refused", () => {
    const added = [{ key: "books", label: "Books", basis: "one_time" as const, amount: 1 }];
    expect(() => computeFeePlan({ ...hannah, diff: { added } })).toThrow(/duplicate/i);
  });
  it.each([
    ["a fractional override", { ...hannah, diff: { overrides: { books: 99.5 } } }],
    ["a negative transport rate", { ...hannah, transport: { area: "Baniyas", monthly: -330 } }],
    ["a fractional percent", { ...hannah, discounts: [officer("Test", 2.5, 0)] }],
  ])("refuses %s (whole dirhams only)", (_, input) => {
    expect(() => computeFeePlan(input)).toThrow(RangeError);
  });
});

describe("terms and ticked months (plan M11, decisions 6 and 7)", () => {
  const withDiff = (input: FeeInput, diff: NonNullable<FeeInput["diff"]>): FeeInput => ({
    ...input,
    diff: { ...input.diff, ...diff },
  });
  const OCT = ten(0b1111110000); // April–September unticked

  it("with every month ticked and every one-time fee in Term 1, terms are on admission + Term 1, Term 2, Term 3", () => {
    expect(computeFeePlan(aisha).terms).toEqual([3317, 3622, 2716]);
    expect(computeFeePlan(daniel).terms).toEqual([3840, 3920, 2940]);
    expect(computeFeePlan(hannah).terms).toEqual([2840, 2520, 1890]);
  });

  it("Aisha with December transport unticked: 3,317 · 3,292 · 2,716 = 9,325", () => {
    const plan = computeFeePlan(withDiff(aisha, { months: { transport: ten(1023 & ~(1 << 6)) } }));
    expect(plan.terms).toEqual([3317, 3292, 2716]);
    expect(plan.totals.year).toBe(9325);
    expect(plan.lines.find((l) => l.key === "transport")).toMatchObject({
      annual: 2970,
      months: ten(1023 & ~(1 << 6)),
    });
    expect(plan.yearly[2]).toMatchObject({ monthly: 1190, total: 3292 });
  });

  it("Daniel with November and December transport unticked: 3,840 · 3,160 · 2,940", () => {
    const plan = computeFeePlan(withDiff(daniel, { months: { transport: ten(1023 & ~(1 << 5) & ~(1 << 6)) } }));
    expect(plan.terms).toEqual([3840, 3160, 2940]);
  });

  it("an October joiner: Term 1 is 0, one-time fees fall in Term 2, ticked tuition and transport only", () => {
    const monthly = { transport: OCT, robotics: OCT, tuition: OCT };
    const plan = computeFeePlan(withDiff(aisha, { months: monthly, terms: { registration: 2, books: 2, uniform: 2 } }));
    expect(plan.terms).toEqual([0, 3316, 2716]);
    expect(plan.lines.find((l) => l.key === "transport")?.annual).toBe(6 * 330);
    expect(plan.lines.find((l) => l.key === "robotics")?.annual).toBe(300);
    expect(plan.lines.find((l) => l.key === "books")).toMatchObject({ term: 2, months: ten(1023) });
    expect(plan.lines.find((l) => l.key === "tuition")).toMatchObject({ annual: 3152, months: OCT });
    expect(plan.totals).toEqual({
      oneTime: 600,
      monthlyPerMonth: 380,
      monthlyPerYear: 2280,
      tuition: 3152,
      year: 6032,
    });
    expect(plan.yearly).toEqual([
      { when: "On admission", months: null, tuition: null, monthly: null, total: 600 },
      { when: "Term 1", months: 0, tuition: 0, monthly: 0, total: 0 },
      { when: "Term 2", months: 3, tuition: 1576, monthly: 1140, total: 2716 },
      { when: "Term 3", months: 3, tuition: 1576, monthly: 1140, total: 2716 },
      { when: "Year", months: 6, tuition: 3152, monthly: 2280, total: 6032 },
    ]);
    const l = letter(withDiff(aisha, { months: monthly, terms: { books: 2 } }));
    expect(l).toContain("Transportation fee / year: 1,980");
    expect(l).toContain("Term 1 fee: 0");
    expect(l).toContain("Term 2 fee: 1,576");
    expect(l).toContain("Total tuition fee: 3,152");
    expect(l).toContain("Total fee: 6,032");
  });

  it("a term with every month unticked is 0", () => {
    const plan = computeFeePlan(withDiff(hannah, { months: { tuition: ten(0b1110000111) } }));
    expect(plan.terms[1]).toBe(0);
    expect(plan.yearly[2]).toMatchObject({ months: 0, tuition: 0, total: 0 });
  });
});

describe("transport by area (plan M13 decision 1)", () => {
  // Baniyas (330) Sep–Nov, then Al Wathba (380) Dec–Mar: the first area keeps the key "transport"
  const moved: FeeInput = {
    ...aisha,
    moreTransport: [{ areaId: "wathba", area: "Al Wathba", monthly: 380 }],
    diff: { ...aisha.diff, months: { transport: ten(0b0000111000), "transport:wathba": ten(0b1111000000) } },
  };
  const plan = computeFeePlan(moved);

  it("gives one transport line per area, each at its own rate over its own months", () => {
    const t = plan.lines.filter((l) => l.kind === "transport");
    expect(t.map((l) => [l.key, l.area, l.amount, l.annual])).toEqual([
      ["transport", "Baniyas", 330, 990],
      ["transport:wathba", "Al Wathba", 380, 1520],
    ]);
    expect(t[1].areaId).toBe("wathba");
    expect(plan.terms).toEqual([2327, 3672, 2866]);
    expect(plan.totals.year).toBe(8865);
  });

  it("prints the letter's transport per year as the sum of the lines", () => {
    const l = plan.letter.filter((x) => x.label.startsWith("Transportation"));
    expect(l).toEqual([{ label: "Transportation fee / year", value: "2,510" }]);
  });

  it("prices a later area by its own override, and refuses a negative rate", () => {
    const set = computeFeePlan({ ...moved, diff: { ...moved.diff, overrides: { "transport:wathba": 400 } } });
    expect(set.lines.find((l) => l.key === "transport:wathba")).toMatchObject({ amount: 400, overridden: true });
    expect(() => computeFeePlan({ ...moved, moreTransport: [{ areaId: "x", area: "X", monthly: -1 }] })).toThrow(
      RangeError,
    );
  });

  it("works when the student's own area is not in the plan", () => {
    const only = computeFeePlan({ ...moved, transport: null });
    expect(only.lines.filter((l) => l.kind === "transport").map((l) => l.key)).toEqual(["transport:wathba"]);
  });
});

describe("a month's own figure and a fee type's months and term (owner, 7 Dec 2026, ADR-038)", () => {
  const withDiff = (input: FeeInput, diff: NonNullable<FeeInput["diff"]>): FeeInput => ({
    ...input,
    diff: { ...input.diff, ...diff },
  });
  const only = (slot: number, figure: number) =>
    tenSlots(Array.from({ length: 10 }, (_, i) => (i === slot ? figure : null)));
  const SEP_MAR = ten(0b1111111000);

  it("no figures: every golden stays as it is", () => {
    expect(computeFeePlan(withDiff(aisha, { monthAmounts: {} })).totals.year).toBe(9655);
  });

  it("a tuition month's figure replaces its share; the term moves by the difference, the other months keep theirs", () => {
    const plan = computeFeePlan(withDiff(aisha, { monthAmounts: { tuition: only(3, 600) } })); // September
    expect(plan.terms).toEqual([3317, 3696, 2716]);
    expect(plan.totals.year).toBe(9729);
    const tuition = plan.lines.find((l) => l.key === "tuition")!;
    expect(tuition.annual).toBe(5329);
    expect(monthFigures(tuition, plan)).toEqual(tenSlots([526, 526, 525, 600, 526, 525, 525, 526, 525, 525]));
    expect(plan.tuition.terms).toEqual([1577, 2102, 1576]); // the breakdown itself is the letter's 30/40/30
  });

  it("a fixed tuition month stays when a discount changes; the other months follow the new shares", () => {
    const plan = computeFeePlan({ ...withDiff(aisha, { monthAmounts: { tuition: only(3, 600) } }), discounts: [] });
    const tuition = plan.lines.find((l) => l.key === "tuition")!;
    expect(plan.tuition.terms).toEqual([1890, 2520, 1890]);
    expect(monthFigures(tuition, plan).slice(5, 9)).toEqual([600, 630, 630, 630]);
    expect(plan.terms[1]).toBe(600 + 3 * 630 + 4 * 380); // September, October–December, transport and robotics
  });

  it("a transport month's figure: the year and the letter follow, the usual per-month figure does not", () => {
    const plan = computeFeePlan(withDiff(aisha, { monthAmounts: { transport: only(6, 200) } })); // December
    expect(plan.lines.find((l) => l.key === "transport")).toMatchObject({ amount: 330, annual: 3170 });
    expect(plan.terms).toEqual([3317, 3492, 2716]);
    expect(plan.totals.monthlyPerMonth).toBe(380);
    expect(letter(withDiff(aisha, { monthAmounts: { transport: only(6, 200) } }))).toContain(
      "Transportation fee / year: 3,170",
    );
  });

  it("an unticked month counts 0 whatever its figure", () => {
    const plan = computeFeePlan(
      withDiff(aisha, { months: { transport: ten(1023 & ~(1 << 6)) }, monthAmounts: { transport: only(6, 200) } }),
    );
    expect(plan.terms).toEqual([3317, 3292, 2716]);
    expect(
      monthFigures(
        plan.lines.find((l) => l.key === "transport")!,
        plan,
      )[8],
    ).toBeNull();
  });

  it("a fee type's own months and term are its lines' defaults; the plan's own ticks win", () => {
    const structure = {
      ...lcGrade7,
      feeTypes: lcGrade7.feeTypes.map((f) =>
        f.key === "robotics" ? { ...f, months: SEP_MAR } : f.key === "books" ? { ...f, term: 2 as const } : f,
      ),
    };
    const plan = computeFeePlan({ ...aisha, structure });
    expect(plan.lines.find((l) => l.key === "robotics")).toMatchObject({ months: SEP_MAR, annual: 350 });
    expect(plan.lines.find((l) => l.key === "books")).toMatchObject({ term: 2 });
    expect(plan.terms).toEqual([3317 - 150 - 600, 3622 + 600, 2716]);
    const own = computeFeePlan(
      withDiff({ ...aisha, structure }, { months: { robotics: ten(1023) }, terms: { books: 1 } }),
    );
    expect(own.terms).toEqual([3317, 3622, 2716]);
  });

  it("refuses a figure list longer than a year can be, or a figure below 0", () => {
    expect(() => computeFeePlan(withDiff(aisha, { monthAmounts: { transport: Array(32).fill(100) } }))).toThrow(
      RangeError,
    );
    expect(() => computeFeePlan(withDiff(aisha, { monthAmounts: { transport: only(0, -1) } }))).toThrow(RangeError);
    expect(() => computeFeePlan(withDiff(aisha, { monthAmounts: { transport: only(0, 1.5) } }))).toThrow(RangeError);
  });
});

describe("the year's own months and terms (ADR-050)", () => {
  it("a September to June year of ten months bills the same year, shared over its own terms", () => {
    const plan = computeFeePlan({ ...aisha, year: septemberYear });
    expect(plan.totals.year).toBe(9655);
    expect(plan.tuition.terms).toEqual([1577, 2102, 1576]); // 30/40/30 whatever the months
    expect(plan.yearly.map((y) => y.months)).toEqual([null, 4, 3, 3, 10]);
    expect(plan.terms).toEqual([600 + 1577 + 4 * 380, 2102 + 3 * 380, 1576 + 3 * 380]);
    const tuition = plan.lines.find((l) => l.key === "tuition")!;
    expect(monthFigures(tuition, plan)).toEqual([395, 394, 394, 394, 701, 701, 700, 526, 525, 525]);
  });

  it("a year that bills July too: eleven months of the monthly fees, the same tuition over one month more", () => {
    const [t1, t2, t3] = aprilYear.termMonths;
    const year = { ...aprilYear, termMonths: [t1, t2 | (1 << 3), t3] as [number, number, number] };
    const plan = computeFeePlan({ ...aisha, year });
    expect(plan.totals).toMatchObject({ monthlyPerYear: 11 * 380, tuition: 5255, year: 600 + 11 * 380 + 5255 });
    expect(plan.terms).toEqual([3317, 2102 + 5 * 380, 2716]);
    const tuition = plan.lines.find((l) => l.key === "tuition")!;
    expect(monthFigures(tuition, plan).slice(3, 9)).toEqual([421, null, 421, 420, 420, 420]);
  });

  it("a tick in a month the year does not bill counts nowhere", () => {
    const july = computeFeePlan({ ...aisha, diff: { ...aisha.diff, months: { transport: ten(1023) | (1 << 3) } } });
    expect(july.totals.year).toBe(9655);
    expect(july.lines.find((l) => l.key === "transport")?.months).toBe(ten(1023));
  });

  it("a line with every month unticked bills nothing", () => {
    const plan = computeFeePlan({ ...aisha, diff: { ...aisha.diff, months: { transport: 0, tuition: 0 } } });
    expect(plan.totals).toMatchObject({ tuition: 0, monthlyPerYear: 500, year: 1100 });
  });
});
