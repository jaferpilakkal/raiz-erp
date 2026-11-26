import { describe, expect, it } from "vitest";
import { MONTHS_OF_TERM, isDue, joinTicks, monthSplit, termOf, termState } from "../terms";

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
    [100, 0, false, "Not due"],
    [100, 0, true, "Unpaid"],
    [100, 40, true, "Part paid"],
    [100, 100, true, "Paid"],
    [100, 120, true, "Overpaid"],
  ] as const)("total %i paid %i due %s → %s", (total, paid, due, state) => {
    expect(termState(total, paid, due)).toBe(state);
  });
});
