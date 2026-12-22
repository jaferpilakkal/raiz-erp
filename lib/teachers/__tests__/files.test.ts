import { describe, expect, it } from "vitest";
import { reportTerm } from "../files";

// April to June, September to December, January to March
const year = { startDate: "2027-04-01", termMonths: [7, 480, 3584] as [number, number, number] };

describe("the term Report cards open on (gap 19)", () => {
  it("is the last that has ended, and Term 1 before any has", () => {
    const on = (day: string) => reportTerm(day, year);
    expect(["2027-03-15", "2027-04-10", "2027-07-15", "2027-10-25", "2027-12-31"].map(on)).toEqual([1, 1, 1, 1, 1]);
    expect(["2028-01-01", "2028-02-10", "2028-03-31"].map(on)).toEqual([2, 2, 2]);
    expect(on("2028-04-01")).toBe(3);
  });

  it("ends a term with its last billed month, whatever the months after it are", () => {
    // Term 2 bills September to November, Term 3 January and February
    const short = { startDate: "2027-04-01", termMonths: [7, 224, 1536] as [number, number, number] };
    expect(["2027-11-30", "2027-12-10", "2028-02-29", "2028-03-10"].map((d) => reportTerm(d, short))).toEqual([
      1, 2, 2, 3,
    ]);
  });
});
