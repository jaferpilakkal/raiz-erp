import { describe, expect, it } from "vitest";
import {
  changeSummary,
  changedLines,
  diffOf,
  feeFingerprint,
  feeInput,
  freezeRows,
  repriceChanges,
  repriceInput,
  rowTarget,
  withRemoved,
  type PlanRow,
} from "@/lib/applications/fee-plan";
import { computeFeePlan, type FeeStructure } from "@/lib/fees";
import { joinTicks } from "@/lib/fees/terms";
import { aisha as aishaInput, aprilYear, lcGrade7, sibling, ten, tenSlots } from "../../../tests/factories";

const staff = { kind: "officer", name: "Staff child", percent: 5, flat: 100 } as const;
const baniyas = { area: "Baniyas", monthly: 330 };
const row = (over: Partial<PlanRow>): PlanRow => ({
  id: "r1",
  kind: "fee_type",
  feeTypeId: "uniform",
  label: "Uniform fee",
  chargeBasis: "one_time",
  amount: 0,
  standardAmount: 350,
  isOverridden: true,
  isRemoved: false,
  sortOrder: 0,
  areaName: null,
  areaId: null,
  monthMask: ten(1023),
  term: null,
  monthAmounts: null,
  ...over,
});

// Aisha (wireframe screen 6) as the officer's diff rows: uniform set to 0, robotics added; registration removed.
const aishaRows: PlanRow[] = [
  row({}),
  row({
    id: "r2",
    feeTypeId: "robotics",
    label: "Robotics club fee",
    chargeBasis: "monthly",
    amount: 50,
    standardAmount: 50,
  }),
];
const aisha = {
  frozen: false,
  year: aprilYear,
  admissionType: "re_registration" as const,
  rows: aishaRows,
  discounts: [sibling, staff],
};

describe("fee plan rows ↔ fee engine (ADR-006)", () => {
  it("before approval the plan is the structure ⊕ the officer's rows: Aisha is 9,655", () => {
    const plan = computeFeePlan(feeInput(aisha, { structure: lcGrade7, transport: baniyas }));
    expect(plan.totals.year).toBe(9655);
    expect(plan.yearly.map((y) => y.total)).toEqual([600, 2717, 3622, 2716, 9655]);
    expect(plan.lines.find((l) => l.key === "uniform")).toMatchObject({ amount: 0, standardAmount: 350 });
  });

  it("diffOf: overrides by line key, removals, and one-off lines in their own order", () => {
    const rows = [
      row({ kind: "tuition", feeTypeId: null, chargeBasis: "termly", amount: 6000, standardAmount: 6300 }),
      row({
        id: "t",
        kind: "transport",
        feeTypeId: null,
        chargeBasis: "monthly",
        isOverridden: false,
        isRemoved: true,
      }),
      row({ id: "b", kind: "adhoc", feeTypeId: null, label: "Trip", amount: 90, standardAmount: null, sortOrder: 2 }),
      row({ id: "a", kind: "adhoc", feeTypeId: null, label: "Exam", amount: 40, standardAmount: null, sortOrder: 1 }),
    ];
    expect(diffOf(rows)).toEqual({
      months: {}, // a one-off row's months and term are read before the freeze too (these hold none)
      terms: {},
      overrides: { tuition: 6000 },
      removed: ["transport"],
      added: [
        { key: "a", label: "Exam", basis: "one_time", amount: 40 },
        { key: "b", label: "Trip", basis: "one_time", amount: 90 },
      ],
    });
  });

  it("an unfrozen plan needs the live structure", () => {
    expect(() => feeInput(aisha, null)).toThrow();
  });

  it("freezing writes every line, removed ones too, and the frozen rows give back the same fees", () => {
    const live = { structure: lcGrade7, transport: baniyas };
    const withRegistrationRemoved = {
      ...aisha,
      rows: [
        ...aishaRows,
        row({
          id: "r3",
          feeTypeId: "registration",
          isOverridden: false,
          isRemoved: true,
          amount: 0,
          standardAmount: 0,
        }),
      ],
    };
    const before = computeFeePlan(feeInput(withRegistrationRemoved, live));
    const rows = freezeRows(withRemoved(feeInput(withRegistrationRemoved, live)));
    expect(rows.map((r) => [r.kind, r.feeTypeId, r.amount, r.standardAmount, r.isRemoved])).toEqual([
      ["fee_type", "registration", 0, 0, true],
      ["fee_type", "books", 600, 600, false],
      ["fee_type", "uniform", 0, 350, false],
      ["fee_type", "robotics", 50, 50, false],
      ["transport", null, 330, 330, false],
      ["tuition", null, 6300, 6300, false],
    ]);
    expect(rows.find((r) => r.kind === "transport")?.areaName).toBe("Baniyas");
    const frozen = { ...withRegistrationRemoved, frozen: true, rows: rows.map((r, i) => ({ ...r, id: `f${i}` })) };
    const after = computeFeePlan(feeInput(frozen, null)); // a frozen plan never reads the structure
    expect(after.totals).toEqual(before.totals);
    expect(after.yearly).toEqual(before.yearly);
    expect(after.letter).toEqual(before.letter);
    expect(after.lines.map((l) => [l.key, l.amount, l.standardAmount])).toEqual(
      before.lines.map((l) => [l.key, l.amount, l.standardAmount]),
    );
  });

  it("a frozen plan without lines (a carried-over pupil) is all zeros, not an error", () => {
    const plan = computeFeePlan(feeInput({ ...aisha, frozen: true, rows: [], discounts: [] }, null));
    expect(plan.totals.year).toBe(0);
  });

  it("withRemoved lists removed lines too, so the ✕ can be taken back", () => {
    const input = feeInput(
      {
        ...aisha,
        rows: [row({ feeTypeId: "books", isOverridden: false, isRemoved: true, amount: 600, standardAmount: 600 })],
      },
      { structure: lcGrade7, transport: null },
    );
    const lines = withRemoved(input);
    expect(lines.find((l) => l.key === "books")).toMatchObject({ removed: true, amount: 600 });
    expect(computeFeePlan(input).lines.some((l) => l.key === "books")).toBe(false);
  });
});

describe("what a fee save changes", () => {
  const lines = withRemoved(feeInput(aisha, { structure: lcGrade7, transport: baniyas }));
  const shownAll = Object.fromEntries(lines.map((l) => [l.key, l.amount]));

  it("saving without touching anything changes nothing", () => {
    expect(changedLines(lines, { amount: shownAll, shown: shownAll, remove: [] })).toEqual([]);
  });

  it("only a typed amount or a flipped ✕ counts; tuition cannot be removed", () => {
    const changed = changedLines(lines, {
      amount: { ...shownAll, books: 550 },
      shown: shownAll,
      remove: ["transport", "tuition"],
    });
    expect(changed).toEqual([
      { key: "books", amount: 550, removed: false },
      { key: "transport", amount: 330, removed: true },
    ]);
  });

  it("an untouched box keeps following the structure even if the structure moved since the page was shown", () => {
    // shown 600, structure now says 650 (the line's current amount): the officer did not change it
    const moved = lines.map((l) => (l.key === "books" ? { ...l, amount: 650, standardAmount: 650 } : l));
    expect(changedLines(moved, { amount: shownAll, shown: shownAll, remove: [] })).toEqual([]);
  });

  it("lines that are not on the submitted form are left alone", () => {
    expect(changedLines(lines, { amount: { books: 1 }, shown: {}, remove: [] })).toEqual([
      { key: "books", amount: 1, removed: false },
    ]);
  });
});

describe("rowTarget: the row a line needs", () => {
  const books = withRemoved(feeInput({ ...aisha, rows: [] }, { structure: lcGrade7, transport: null })).find(
    (l) => l.key === "books",
  )!;
  const robotics = withRemoved(feeInput(aisha, { structure: lcGrade7, transport: null })).find(
    (l) => l.key === "robotics",
  )!;

  it("before approval, back to the standard amount and not removed: no row (the line follows the structure)", () => {
    expect(rowTarget(books, { key: "books", amount: 600, removed: false }, false)).toBeNull();
  });
  it("before approval, a different amount or a removal is the student's own row", () => {
    expect(rowTarget(books, { key: "books", amount: 0, removed: false }, false)).toEqual({
      amount: 0,
      isOverridden: true,
      isRemoved: false,
    });
    expect(rowTarget(books, { key: "books", amount: 600, removed: true }, false)).toEqual({
      amount: 600,
      isOverridden: false,
      isRemoved: true,
    });
  });
  it("a selected fee type stays the student's even at its standard amount", () => {
    expect(rowTarget(robotics, { key: "robotics", amount: 50, removed: false }, false)).toEqual({
      amount: 50,
      isOverridden: true,
      isRemoved: false,
    });
  });
  it("after approval every line keeps its row", () => {
    expect(rowTarget(books, { key: "books", amount: 600, removed: false }, true)).toEqual({
      amount: 600,
      isOverridden: false,
      isRemoved: false,
    });
  });
});

describe("what Approve compares with the page (feeFingerprint)", () => {
  const priced = (s: typeof lcGrade7) =>
    computeFeePlan(feeInput({ ...aisha, rows: [], discounts: [] }, { structure: s, transport: baniyas }));
  it("the same fees give the same fingerprint; moving AED 100 from tuition to uniform does not", () => {
    const shown = priced(lcGrade7);
    const moved = priced({
      tuition: { annualNew: 6800, annualRereg: 6200 },
      feeTypes: lcGrade7.feeTypes.map((t) => (t.key === "uniform" ? { ...t, amount: 450 } : t)),
    });
    expect(moved.totals.year).toBe(shown.totals.year);
    expect(feeFingerprint(priced(lcGrade7))).toBe(feeFingerprint(shown));
    expect(feeFingerprint(moved)).not.toBe(feeFingerprint(shown));
  });
  it("a one-time fee type moved to Term 3 changes it, though the letter and the yearly rows do not (Codex on #148)", () => {
    const shown = priced(lcGrade7);
    const later = priced({
      ...lcGrade7,
      feeTypes: lcGrade7.feeTypes.map((t) => (t.basis === "one_time" ? { ...t, term: 3 as const } : t)),
    });
    expect(later.yearly.map((y) => y.total)).toEqual(shown.yearly.map((y) => y.total));
    expect(later.terms).not.toEqual(shown.terms);
    expect(feeFingerprint(later)).not.toBe(feeFingerprint(shown));
  });
});

describe("a grade or type corrected after approval (repriceInput, ADR-023)", () => {
  // GRADE-6 on the sheet: tuition 6,500 / 6,000, books 550, uniform 350 (robotics is the made-up selected fee type)
  const lcGrade6 = {
    tuition: { annualNew: 6500, annualRereg: 6000 },
    feeTypes: lcGrade7.feeTypes.map((t) => ({ ...t, amount: { books: 550, uniform: 350 }[t.key] ?? t.amount })),
  };
  // GRADE-7 new, frozen at approval: tuition set by hand to 6,000, uniform ✕, robotics taken at 60 by hand, a one-off
  // trip, Baniyas set by hand to 300, sibling verified
  const frozen: PlanRow[] = freezeRows(
    withRemoved({
      year: aprilYear,
      structure: lcGrade7,
      admissionType: "new",
      transport: baniyas,
      diff: {
        overrides: { tuition: 6000, robotics: 60, transport: 300 },
        removed: ["uniform"],
        added: [{ key: "trip", label: "School trip", basis: "one_time", amount: 150 }],
      },
      discounts: [sibling],
    }),
  ).map((r, i) => ({ ...r, id: r.kind === "adhoc" ? "trip" : `r${i}` }));
  const before = computeFeePlan(
    feeInput({ frozen: true, year: aprilYear, admissionType: "new", rows: frozen, discounts: [sibling] }, null),
  );
  const after = computeFeePlan(repriceInput(aprilYear, frozen, [sibling], lcGrade6, "new", undefined));
  const line = (key: string) => after.lines.find((l) => l.key === key);

  it("prices the corrected grade from the sheet: G1–6 new + sibling is 5,850 in 1,755 · 2,340 · 1,755", () => {
    expect(after.tuition).toMatchObject({ annual: 6500, net: 5850, terms: [1755, 2340, 1755] });
    expect(line("tuition")).toMatchObject({ amount: 6500, overridden: false });
    expect(line("books")?.amount).toBe(550);
    expect(line("registration")?.amount).toBe(200);
  });

  it("keeps the officer's choices: ✕ lines, selected fee types (at the sheet's figure), one-off lines, transport", () => {
    expect(line("uniform")).toBeUndefined();
    expect(line("robotics")).toMatchObject({ amount: 50, standardAmount: 50 });
    expect(line("trip")).toMatchObject({ amount: 150, kind: "adhoc" });
    expect(line("transport")).toMatchObject({ amount: 300, standardAmount: 330, overridden: true });
    expect(after.tuition.totalPercent).toBe(10);
  });

  it("keeps every row's ticks and term by line key; a moved join month moves them, a hand untick stays (M13 decision 11)", () => {
    const december = 1 << 8;
    const hand = frozen.map((r) =>
      r.kind === "transport" ? { ...r, monthMask: ten(1023) & ~december } : r.id === "trip" ? { ...r, term: 1 } : r,
    );
    const same = computeFeePlan(repriceInput(aprilYear, hand, [sibling], lcGrade6, "new", undefined));
    expect(same.lines.find((l) => l.key === "transport")?.months).toBe(ten(1023) & ~december);
    expect(same.lines.find((l) => l.key === "trip")?.term).toBe(1);
    const april = { mask: ten(1023), term: 1 as const };
    const september = { mask: ten(0b1111111000), term: 2 as const };
    const out = computeFeePlan(
      repriceInput(aprilYear, hand, [sibling], lcGrade6, "new", undefined, { from: april, to: september }),
    );
    expect(out.lines.find((l) => l.key === "transport")?.months).toBe(ten(0b1110111000)); // Apr–Aug off, December still off
    expect(out.lines.find((l) => l.key === "tuition")?.months).toBe(september.mask);
    expect(out.lines.find((l) => l.key === "trip")?.term).toBe(2); // it was in the old join term
    const other = hand.map((r) => (r.id === "trip" ? { ...r, term: 3 as const } : r));
    const kept = repriceInput(aprilYear, other, [sibling], lcGrade6, "new", undefined, { from: april, to: september });
    expect(computeFeePlan(kept).lines.find((l) => l.key === "trip")?.term).toBe(3); // another term keeps its own
  });

  it("a line only the corrected grade has starts from the current join: months from the join month, one-time in its term", () => {
    const join = { mask: ten(0b1111100000), term: 2 as const }; // admitted in November
    const extra: FeeStructure = {
      ...lcGrade6,
      feeTypes: [
        ...lcGrade6.feeTypes,
        { key: "club", label: "Club", basis: "monthly", appliesTo: "all_in_grade", amount: 100 },
        { key: "kit", label: "Kit", basis: "one_time", appliesTo: "all_in_grade", amount: 80 },
      ],
    };
    const out = computeFeePlan(repriceInput(aprilYear, frozen, [sibling], extra, "new", join));
    expect(out.lines.find((l) => l.key === "club")).toMatchObject({ months: join.mask, annual: 500 });
    expect(out.lines.find((l) => l.key === "kit")?.term).toBe(2);
    expect(out.lines.find((l) => l.key === "trip")?.term).toBe(1); // a line the old plan had keeps its own
  });

  it("re-registration waives registration: G7 re-reg + sibling + Staff child 5% + AED 100 is 5,255", () => {
    const rereg = computeFeePlan(
      repriceInput(aprilYear, frozen, [sibling, staff], lcGrade7, "re_registration", undefined),
    );
    expect(rereg.lines.find((l) => l.key === "registration")).toMatchObject({ amount: 0, standardAmount: 0 });
    expect(rereg.tuition).toMatchObject({ annual: 6300, net: 5255, terms: [1577, 2102, 1576] });
  });

  it("the preview lists the lines that move, a figure set by hand marked, and every yearly total", () => {
    const { lines, yearly } = repriceChanges(before, after);
    expect(lines).toEqual([
      { key: "books", label: "Books & activity fee", before: 600, after: 550, byHand: false },
      { key: "robotics", label: "Robotics club fee", before: 600, after: 500, byHand: true },
      { key: "tuition", label: "Tuition fee", before: 5400, after: 5850, byHand: true },
    ]);
    expect(yearly.map((y) => y.when)).toEqual(["On admission", "Term 1", "Term 2", "Term 3", "Year"]);
    expect(yearly.at(-1)).toEqual({ when: "Year", before: before.totals.year, after: after.totals.year });
    expect(after.totals.year).toBe(200 + 550 + 150 + (50 + 300) * 10 + 5850);
  });

  it("nothing moves when the grade's figures are the same", () => {
    expect(repriceChanges(before, before).lines).toEqual([]);
  });
});

describe("plan rows carry the ticks (M11 task 4)", () => {
  const live = { structure: lcGrade7, transport: baniyas };
  const october = joinTicks("2027-10-05", aprilYear); // April–September unticked, one-time term 2
  const lineOf = (p: ReturnType<typeof computeFeePlan>, key: string) => p.lines.find((l) => l.key === key)!;

  it("an unfrozen plan takes the join's ticks, whatever a row of a structure line stores", () => {
    // robotics is an added (`selected`) line: its row's own months count (next test), so it keeps all ten here
    const stale = aishaRows.map((r) =>
      r.feeTypeId === "robotics" ? r : { ...r, monthMask: 5, term: r.chargeBasis === "one_time" ? 3 : null },
    );
    const plan = computeFeePlan(feeInput({ ...aisha, rows: stale }, live, october));
    expect(october).toEqual({ mask: ten(1008), term: 2 });
    expect(lineOf(plan, "tuition").months).toBe(october.mask);
    expect(lineOf(plan, "transport").months).toBe(october.mask);
    expect(lineOf(plan, "robotics").months).toBe(october.mask);
    expect(lineOf(plan, "uniform")).toMatchObject({ term: 2 });
    expect(lineOf(plan, "books")).toMatchObject({ term: 2 });
    expect(plan.yearly[1].total).toBe(0); // Term 1 (April–June) is all unticked
  });

  it("an added line keeps the months or term chosen when it was added, within the join (owner, 7 Dec 2026)", () => {
    const SEP_MAR = ten(0b1111111000);
    const trip = row({
      id: "trip",
      kind: "adhoc",
      feeTypeId: null,
      label: "Trip",
      amount: 90,
      standardAmount: null,
      term: 3,
    });
    const rows = aishaRows.map((r) => (r.feeTypeId === "robotics" ? { ...r, monthMask: SEP_MAR } : r));
    const plan = computeFeePlan(feeInput({ ...aisha, rows: [...rows, trip] }, live, october));
    expect(lineOf(plan, "robotics").months).toBe(october.mask & SEP_MAR); // October–March
    expect(lineOf(plan, "trip").term).toBe(3); // the later of Term 3 and the join's Term 2
    const april = joinTicks("2027-04-01", aprilYear);
    expect(lineOf(computeFeePlan(feeInput({ ...aisha, rows }, live, april)), "robotics").months).toBe(SEP_MAR);
  });

  it("a fee type's own months and term are its line's, within the join; an amount row's placeholders do not count", () => {
    const structure = {
      ...lcGrade7,
      feeTypes: lcGrade7.feeTypes.map((f) =>
        f.key === "uniform" ? { ...f, term: 3 as const } : f.key === "books" ? { ...f, term: 1 as const } : f,
      ),
    };
    // uniform's row (amount 0) holds the placeholder Term 1; the type's Term 3 wins
    const plan = computeFeePlan(feeInput(aisha, { structure, transport: baniyas }, october));
    expect(lineOf(plan, "uniform").term).toBe(3);
    expect(lineOf(plan, "books").term).toBe(2); // Term 1 type, October join: Term 2
  });

  it("without a join the plan is as before: all ticked, Term 1", () => {
    const plan = computeFeePlan(feeInput(aisha, live));
    expect(lineOf(plan, "tuition").months).toBe(ten(1023));
    expect(lineOf(plan, "uniform").term).toBe(1);
  });

  it("freezeRows writes the join's ticks and a frozen plan reads them, not the date", () => {
    const rows = freezeRows(withRemoved(feeInput(aisha, live, october)));
    expect(rows.find((r) => r.kind === "tuition")?.monthMask).toBe(october.mask);
    expect(rows.find((r) => r.feeTypeId === "uniform")).toMatchObject({ monthMask: ten(1023), term: 2 });
    expect(rows.find((r) => r.feeTypeId === "robotics")).toMatchObject({ monthMask: october.mask, term: null });
    const frozen = { ...aisha, frozen: true, rows: rows.map((r, i) => ({ ...r, id: `f${i}` })) };
    const other = joinTicks("2027-04-01", aprilYear); // a different date changes nothing once frozen
    expect(computeFeePlan(feeInput(frozen, null, other))).toEqual(computeFeePlan(feeInput(frozen, null)));
    const priced = computeFeePlan(feeInput(frozen, null));
    const unfrozen = computeFeePlan(feeInput(aisha, live, october));
    expect(priced.totals).toEqual(unfrozen.totals);
    expect(priced.yearly).toEqual(unfrozen.yearly);
  });
});

describe("a month's own figure in a frozen plan (owner, 7 Dec 2026)", () => {
  const live = { structure: lcGrade7, transport: baniyas };
  const only = (slot: number, figure: number) =>
    tenSlots(Array.from({ length: 10 }, (_, i) => (i === slot ? figure : null)));
  const frozenRows = freezeRows(withRemoved(feeInput(aisha, live))).map((r, i) => ({ ...r, id: `f${i}` }));
  const withFigure = (kind: PlanRow["kind"], figures: (number | null)[]) =>
    frozenRows.map((r) => (r.kind === kind ? { ...r, monthAmounts: figures } : r));
  const plan = (rows: PlanRow[]) => computeFeePlan(feeInput({ ...aisha, frozen: true, rows }, null));

  it("rows carry their figures to the engine and the freeze writes them back", () => {
    const rows = withFigure("transport", only(6, 200));
    expect(diffOf(rows, true).monthAmounts).toEqual({ transport: only(6, 200) });
    expect(plan(rows).terms).toEqual([3317, 3492, 2716]);
    const again = freezeRows(withRemoved(feeInput({ ...aisha, frozen: true, rows }, null)));
    expect(again.find((r) => r.kind === "transport")?.monthAmounts).toEqual(only(6, 200));
    expect(again.find((r) => r.kind === "tuition")?.monthAmounts).toBeNull();
  });

  it("a correction keeps transport's figures and drops tuition's, which the preview marks as set by hand", () => {
    const rows = [...withFigure("transport", only(6, 200))].map((r) =>
      r.kind === "tuition" ? { ...r, monthAmounts: only(3, 600) } : r,
    );
    const input = repriceInput(aprilYear, rows, aisha.discounts, lcGrade7, "re_registration", undefined);
    expect(input.diff?.monthAmounts).toEqual({ transport: only(6, 200) });
    const changes = repriceChanges(plan(rows), computeFeePlan(input));
    expect(changes.lines.find((l) => l.key === "tuition")).toMatchObject({ byHand: true });
  });

  it("changeSummary names the month whose figure was set", () => {
    expect(changeSummary(plan(frozenRows), plan(withFigure("transport", only(6, 200))))).toBe(
      "transport December set to 200 · Term 2 3,622 → 3,492",
    );
  });
});

describe("transport by area in a frozen plan (plan M13 decision 1)", () => {
  const tr = (id: string, sortOrder: number, areaId: string, areaName: string, amount: number, monthMask: number) =>
    row({
      id,
      kind: "transport",
      feeTypeId: null,
      label: "Transportation fee",
      chargeBasis: "monthly",
      amount,
      standardAmount: amount,
      isOverridden: false,
      sortOrder,
      areaId,
      areaName,
      monthMask,
    });
  const rows = [
    row({
      id: "t",
      kind: "tuition",
      feeTypeId: null,
      label: "Tuition fee",
      chargeBasis: "termly",
      amount: 6500,
      standardAmount: 6500,
      isOverridden: false,
      sortOrder: 0,
    }),
    tr("b", 1, "baniyas", "Baniyas", 330, ten(0b0000111000)),
    tr("w", 2, "wathba", "Al Wathba", 380, ten(0b1111000000)),
  ];
  const frozen = { frozen: true, year: aprilYear, admissionType: "new" as const, rows, discounts: [] };

  it("keys the first area 'transport' and the next by its area, and reads both back", () => {
    const input = feeInput(frozen, null);
    expect(input.moreTransport).toEqual([{ areaId: "wathba", area: "Al Wathba", monthly: 380 }]);
    expect(input.diff?.months).toMatchObject({ transport: ten(0b0000111000), "transport:wathba": ten(0b1111000000) });
    const lines = computeFeePlan(input).lines.filter((l) => l.kind === "transport");
    expect(lines.map((l) => [l.key, l.annual])).toEqual([
      ["transport", 990],
      ["transport:wathba", 1520],
    ]);
  });

  it("freezeRows keeps each area's own id, the first included; a hand amount on a later area keeps its key", () => {
    const input = feeInput(
      { ...frozen, rows: [rows[0], rows[1], { ...rows[2], amount: 400, isOverridden: true }] },
      null,
    );
    const out = freezeRows(withRemoved(input)).filter((r) => r.kind === "transport");
    expect(out.map((r) => [r.areaName, r.areaId, r.amount, r.monthMask])).toEqual([
      ["Baniyas", "baniyas", 330, ten(0b0000111000)],
      ["Al Wathba", "wathba", 400, ten(0b1111000000)],
    ]);
  });

  it("a re-price keeps every area's ticks and amounts", () => {
    const g6 = { tuition: { annualNew: 6500, annualRereg: 6000 }, feeTypes: [] };
    const out = computeFeePlan(repriceInput(aprilYear, rows, [], g6, "new", undefined));
    expect(out.lines.filter((l) => l.kind === "transport").map((l) => [l.key, l.annual])).toEqual([
      ["transport", 990],
      ["transport:wathba", 1520],
    ]);
  });
});

describe("changeSummary: the wording of a fee change (plan M13, decision 13)", () => {
  const withMonths = (months: number) =>
    computeFeePlan({ ...aishaInput, diff: { ...aishaInput.diff, months: { transport: months } } });
  const all = withMonths(ten(1023));
  const noDec = withMonths(ten(1023 & ~(1 << 6)));
  it("Aisha's December transport untick", () => {
    expect(changeSummary(all, noDec)).toBe("unticked December transport (330) · Term 2 3,622 → 3,292");
  });
  it("the reverse ticks it again", () => {
    expect(changeSummary(noDec, all)).toBe("ticked December transport (330) · Term 2 3,292 → 3,622");
  });
  it("an amount set and several months", () => {
    const after = computeFeePlan({
      ...aishaInput,
      transport: { area: "Baniyas", monthly: 400 },
      diff: { ...aishaInput.diff, months: { transport: ten(1023 & ~(3 << 5)) } },
    });
    expect(changeSummary(all, after)).toBe(
      "unticked November, December transport (660) · transport set to 400 · Term 1 3,317 → 3,527 · Term 2 3,622 → 3,102 · Term 3 2,716 → 2,926",
    );
  });
  it("nothing changed", () => expect(changeSummary(all, all)).toBe(""));
  it("a line added and a line removed", () => {
    const trip = { key: "x", label: "Field trip", basis: "one_time" as const, amount: 120 };
    const withTrip = computeFeePlan({ ...aishaInput, diff: { ...aishaInput.diff, added: [trip], terms: { x: 2 } } });
    expect(changeSummary(all, withTrip)).toBe("added field trip (120) · Term 2 3,622 → 3,742");
    expect(changeSummary(withTrip, all)).toBe("removed field trip · Term 2 3,742 → 3,622");
  });
});
