import { describe, expect, it } from "vitest";
import {
  lastLeft,
  monthsIn,
  openingYear,
  overlap,
  spanOf,
  yearAfter,
  yearBefore,
  yearFollowing,
  yearOn,
} from "@/lib/years";

const y = (label: string, startDate: string, endDate: string, hasChildren = true) => ({
  label,
  startDate,
  endDate,
  hasChildren,
});
const a = y("2026-2027", "2026-04-01", "2027-03-31");
const b = y("2027-2028", "2027-04-01", "2028-03-31");
const c = y("2028-2029", "2028-04-01", "2029-03-31");

describe("the year of a day", () => {
  it("is the one that contains it, its first and last day included, in any order given", () => {
    expect(yearOn([c, a, b], "2027-04-01")).toBe(b);
    expect(yearOn([c, a, b], "2028-03-31")).toBe(b);
    expect(yearOn([c, a, b], "2028-04-01")).toBe(c);
  });

  it("is the next one on a day between two years, and before the first", () => {
    const late = y("2028-2029", "2028-09-01", "2029-06-30");
    expect(yearOn([b, late], "2028-06-15")).toBe(late);
    expect(yearOn([b, late], "2026-01-01")).toBe(b);
  });

  it("is the last one once every year is over, and none without years", () => {
    expect(yearOn([a, b], "2030-01-01")).toBe(b);
    expect(yearOn([], "2030-01-01")).toBeNull();
  });

  it("is each institution's own when their dates differ", () => {
    const schoolYear = y("2027-2028", "2027-09-01", "2028-08-31");
    const before = y("2026-2027", "2026-09-01", "2027-08-31");
    expect(yearOn([a, b], "2027-05-01")).toBe(b);
    expect(yearOn([before, schoolYear], "2027-05-01")).toBe(before);
  });
});

describe("the year a page opens on", () => {
  it("is the day's year, even with next year's children already there", () => {
    expect(openingYear([b, c], "2028-01-15")).toBe(b);
  });

  it("is the next one while the day's year has no children", () => {
    const empty = { ...a, hasChildren: false };
    expect(openingYear([empty, b], "2027-01-15")).toBe(b);
    expect(openingYear([empty, { ...b, hasChildren: false }, c], "2027-01-15")?.label).toBe("2027-2028");
  });

  it("stays on an empty year with none after it", () => {
    const empty = { ...b, hasChildren: false };
    expect(openingYear([a, empty], "2027-05-01")).toBe(empty);
    expect(openingYear([], "2027-05-01")).toBeNull();
  });
});

it("finds the year that follows another's last day, never the last one there is", () => {
  expect(yearFollowing([c, a, b], b.endDate)).toBe(c);
  expect(yearFollowing([c, a], b.endDate)).toBe(c); // the first after a gap
  expect(yearFollowing([a, b], b.endDate)).toBeNull();
});

it("finds the year before one, over a gap too", () => {
  expect(yearBefore([c, a, b], c)).toBe(b);
  expect(yearBefore([c, a], c)).toBe(a);
  expect(yearBefore([a, b], a)).toBeNull();
});

it("finds the year after one, over a gap too", () => {
  expect(yearAfter([c, a], a)).toBe(c);
  expect(yearAfter([a, b, c], c)).toBeNull();
});

it("a year's days start where the one before ended, so a day between two is in one", () => {
  const gap = { startDate: "2027-09-01", endDate: "2028-06-30" };
  expect(spanOf([gap, a], gap)).toEqual({ from: "2027-04-01", to: "2028-06-30" });
  expect(spanOf([gap, a], a)).toEqual({ from: "2026-04-01", to: "2027-03-31" });
});

it("counts the calendar months a year touches", () => {
  expect(monthsIn(b)).toBe(12);
  expect(monthsIn({ startDate: "2027-04-15", endDate: "2028-09-01" })).toBe(18);
  expect(monthsIn({ startDate: "2027-04-01", endDate: "2072-03-31" })).toBe(540);
});

it("sees two years that share a day", () => {
  expect(overlap(a, b)).toBe(false);
  expect(overlap(a, { startDate: "2027-03-31", endDate: "2028-03-30" })).toBe(true);
});

it("finds the year a child was last at school in, never a later place given up before it began (DR-06)", () => {
  const left = (year: typeof a, endedOn: string) => ({ ...year, endedOn });
  const last = (...newestFirst: ReturnType<typeof left>[]) => lastLeft(newestFirst).label;
  // next year's place given up in January, before this year ended in March
  expect(last(left(c, "2028-01-10"), left(b, "2028-03-31"), left(a, "2027-03-31"))).toBe(b.label);
  // left in November; a place for next year approved after that, and given up in February
  expect(last(left(c, "2028-02-10"), left(b, "2027-11-15"))).toBe(b.label);
  // this year left in February, which withdrew next year's place the same day
  expect(last(left(c, "2028-02-15"), left(b, "2028-02-15"))).toBe(b.label);
  // next year begun: left in June, the old year finished or withdrawn that same day
  expect(last(left(c, "2028-06-10"), left(b, "2028-03-31"))).toBe(c.label);
  expect(last(left(c, "2028-06-10"), left(b, "2028-06-10"))).toBe(c.label);
  // a first place given up before it began is all there is
  expect(last(left(c, "2028-01-10"))).toBe(c.label);
});
