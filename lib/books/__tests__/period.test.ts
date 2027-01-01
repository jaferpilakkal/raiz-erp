import { describe, expect, it } from "vitest";
import { parseSheetQuery } from "@/lib/validators/books";
import { nextDay } from "../dates";
import { besides, periodOf, periodsOf, type Calendar } from "../period";

const YEAR = { label: "2026–2027", startDate: "2026-04-01", endDate: "2027-03-31", termMonths: [7, 480, 3584] as [number, number, number] }; // prettier-ignore
const c: Calendar = { today: "2027-01-13", goLive: "2026-04-10", yearMonth: 4, years: [YEAR] };

describe("the periods of a sheet", () => {
  it("a day: today unless another is asked for, never after today or before the books started", () => {
    expect(periodOf("day", undefined, c)).toEqual({ by: "day", key: "2027-01-13", label: "13 Jan 2027", title: "Daily sheet", from: "2027-01-13", to: "2027-01-13", ends: "2027-01-13" }); // prettier-ignore
    expect(periodOf("day", "2026-12-31", c).from).toBe("2026-12-31");
    expect(periodOf("day", "2027-02-01", c).key).toBe("2027-01-13");
    expect(periodOf("day", "2026-01-01", c).key).toBe("2026-04-10");
    expect(periodOf("day", "not a day", c).key).toBe("2027-01-13");
    for (const none of ["2026-06-31", "2026-13-01", "2026"]) expect(periodOf("day", none, c).key).toBe("2027-01-13");
  });
  it("a month, cut to the days there are", () => {
    expect(periodOf("month", undefined, c)).toMatchObject({ key: "2027-01", label: "Jan 2027", title: "Monthly sheet", from: "2027-01-01", to: "2027-01-13", ends: "2027-01-31" }); // prettier-ignore
    expect(periodOf("month", "2026-04", c)).toMatchObject({ from: "2026-04-10", to: "2026-04-30" });
    expect(periodOf("month", "2026-03", c).key).toBe("2027-01"); // before the books started: the current one
    expect(periodsOf("month", c)).toHaveLength(10);
  });
  it("a quarter of the financial year, whichever month that starts in", () => {
    expect(periodOf("quarter", undefined, c)).toMatchObject({ key: "2027-01", label: "Q4, Jan–Mar 2027", title: "Quarterly sheet", from: "2027-01-01", to: "2027-01-13" }); // prettier-ignore
    expect(periodsOf("quarter", c).map((p) => p.label)).toEqual(["Q1, Apr–Jun 2026", "Q2, Jul–Sep 2026", "Q3, Oct–Dec 2026", "Q4, Jan–Mar 2027"]); // prettier-ignore
    expect(periodOf("quarter", undefined, { ...c, yearMonth: 11 })).toMatchObject({ label: "Q1, Nov 2026–Jan 2027", from: "2026-11-01" }); // prettier-ignore
  });
  it("a term of the academic year: July and August are in Term 2", () => {
    expect(periodsOf("term", c).map((p) => [p.key, p.label, p.from, p.to])).toEqual([
      ["2026-04", "Term 1, 2026–2027", "2026-04-10", "2026-06-30"],
      ["2026-07", "Term 2, 2026–2027", "2026-07-01", "2026-12-31"],
      ["2027-01", "Term 3, 2026–2027", "2027-01-01", "2027-01-13"],
    ]);
    expect(periodOf("term", "2026-07", c).title).toBe("Term sheet");
  });
  it("a financial year", () => {
    expect(periodOf("year", undefined, c)).toMatchObject({ key: "2026-04", label: "2026–2027", title: "Yearly sheet", from: "2026-04-10", to: "2027-01-13" }); // prettier-ignore
    expect(periodsOf("year", { ...c, yearMonth: 1 }).map((p) => p.label)).toEqual(["2026", "2027"]);
  });
  it("leads to the one before and the one after, as far as there are any", () => {
    expect(besides(periodOf("day", undefined, c), c)).toEqual({ previous: "2027-01-12", next: undefined });
    expect(besides(periodOf("day", c.goLive, c), c)).toEqual({ previous: undefined, next: nextDay(c.goLive) });
    expect(besides(periodOf("term", "2026-07", c), c)).toEqual({ previous: "2026-04", next: "2027-01" });
    expect(besides(periodOf("year", undefined, c), c)).toEqual({ previous: undefined, next: undefined });
  });
  it("without an academic year there is no term to show", () => {
    expect(periodsOf("term", { ...c, years: [] })).toEqual([]);
    expect(periodOf("term", undefined, { ...c, years: [] }).by).toBe("month");
  });
});

describe("the address of a sheet", () => {
  it("reads what it knows and leaves the rest", () => {
    expect(parseSheetQuery({ by: "month", on: "2026-12", show: "expenses" })).toEqual({ by: "month", on: "2026-12", show: "expenses" }); // prettier-ignore
    expect(parseSheetQuery({ by: "week", on: ["x", "y"], show: "toString" })).toEqual({ by: "day", on: undefined, show: undefined }); // prettier-ignore
  });
});
