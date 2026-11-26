import { describe, expect, it } from "vitest";
import { termOf } from "../terms";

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
