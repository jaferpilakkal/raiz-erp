import { describe, expect, it } from "vitest";
import {
  daysAfter,
  daysLabel,
  daysText,
  employmentOn,
  lastWorkingDay,
  leaveDays,
  leaveTotals,
  monthBefore,
  monthsFrom,
  paidDays,
  schoolYear,
  workingDays,
} from "@/lib/hr/days";

const nationalDay = [{ from: "2027-12-02", to: "2027-12-03" }];

it("the employment on a day, else the one that starts or started last", () => {
  const [first, second] = [
    { joinedOn: "2023-09-01", lastDay: "2025-01-14" },
    { joinedOn: "2025-01-15", lastDay: null },
  ];
  const own = [first, second];
  expect(employmentOn(own, "2025-01-14")).toBe(first);
  expect(employmentOn(own, "2025-01-15")).toBe(second);
  const left = { ...second, lastDay: "2027-06-30" };
  expect(employmentOn([left, first], "2027-07-01")).toBe(left); // nobody employs them
  expect(employmentOn([second], "2024-01-01")).toBe(second); // it has not started
  expect(employmentOn([], "2025-01-15")).toBeNull();
});

describe("working days", () => {
  it("Sara's long leave is 28 days: no weekend, no National Day", () => {
    expect(workingDays("2027-11-01", "2027-12-10", nationalDay)).toBe(28);
  });
  it("a weekend is none", () => expect(workingDays("2027-10-23", "2027-10-24", [])).toBe(0));
  it("the last working day of October 2027 is Friday the 29th", () => {
    expect(lastWorkingDay("2027-10", [])).toBe("2027-10-29");
    expect(lastWorkingDay("2027-12", [{ from: "2027-12-13", to: "2027-12-31" }])).toBe("2027-12-10");
    expect(lastWorkingDay("2027-12", [{ from: "2027-12-01", to: "2027-12-31" }])).toBeNull();
  });
});

it("months count over the turn of the year", () => {
  expect(monthBefore("2028-01")).toBe("2027-12");
  expect(daysAfter("2027-12-25", 14)).toBe("2028-01-08");
  expect(monthsFrom("2027-11", 4)).toEqual(["2027-11", "2027-12", "2028-01", "2028-02"]);
});

describe("paid days of 30", () => {
  it.each([
    ["2027-10", "2025-01-01", null, 30],
    ["2027-10", "2027-10-18", null, 14],
    ["2027-10", "2025-01-01", "2027-10-15", 15],
    ["2027-10", "2027-11-01", null, 0],
    ["2027-11", "2025-01-01", "2027-10-31", 0],
  ])("%s, joined %s, left %s", (month, joined, left, days) => expect(paidDays(month, joined, left)).toBe(days));
});

describe("a person's leave", () => {
  it("half a day is half, on a holiday it is none", () => {
    expect(leaveDays({ from: "2027-10-20", to: "2027-10-20", half: true }, [])).toBe(0.5);
    expect(leaveDays({ from: "2027-12-02", to: "2027-12-02", half: true }, nationalDay)).toBe(0);
  });
  it("the school year runs from April to March", () => {
    expect(schoolYear("2027-10-25")).toEqual({ from: "2027-04-01", to: "2028-03-31" });
    expect(schoolYear("2028-03-31")).toEqual({ from: "2027-04-01", to: "2028-03-31" });
  });
  it("the year's totals take only its own days of a leave that runs past it", () => {
    const year = schoolYear("2027-10-25");
    const leaves = [
      { from: "2027-03-30", to: "2027-04-02", half: false, decision: "paid_medical" as const }, // two of four
      { from: "2027-10-20", to: "2027-10-20", half: true, decision: "unpaid" as const },
      { from: "2027-10-25", to: "2027-10-25", half: false, decision: null },
      { from: "2026-10-26", to: "2026-10-26", half: false, decision: "unpaid" as const }, // another year
    ];
    expect(leaveTotals(leaves, year, [])).toEqual({ off: 3.5, paid: 2, unpaid: 0.5, open: 1 });
  });
  it("is written with a half", () => {
    expect([0, 0.5, 2, 2.5].map(daysText)).toEqual(["0", "½", "2", "2½"]);
    expect([0.5, 1, 28].map(daysLabel)).toEqual(["half a day", "1 day", "28 days"]);
  });
});
