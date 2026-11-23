import { describe, expect, it } from "vitest";
import {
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
import { computeFeePlan } from "@/lib/fees";
import { lcGrade7, sibling } from "../../../tests/factories";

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
    feeInput({ frozen: true, admissionType: "new", rows: frozen, discounts: [sibling] }, null),
  );
  const after = computeFeePlan(repriceInput(frozen, [sibling], lcGrade6, "new"));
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

  it("re-registration waives registration: G7 re-reg + sibling + Staff child 5% + AED 100 is 5,255", () => {
    const rereg = computeFeePlan(repriceInput(frozen, [sibling, staff], lcGrade7, "re_registration"));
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
