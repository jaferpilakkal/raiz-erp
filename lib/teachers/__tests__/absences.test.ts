import { describe, expect, it } from "vitest";
import { absenceFigures, counted, dayRefusal, type AbsenceDay } from "../absences";

// October 2027: the 1st is a Friday, so the 25th is a Monday.
const TODAY = "2027-10-25";
const at = (day: string, over: Partial<AbsenceDay> = {}): AbsenceDay => ({
  day,
  half: false,
  approved: false,
  ...over,
});
const holiday = (from: string, to = from) => ({ from, to });

describe("days away", () => {
  it("counts whole days, halves, and which had approved leave", () => {
    const rows = [at("2027-10-25"), at("2027-10-22", { half: true }), at("2027-10-21", { approved: true })];
    expect(absenceFigures(rows, [], TODAY)).toEqual({ away: 2.5, approved: 1, without: 1.5 });
    expect(absenceFigures([], [], TODAY)).toEqual({ away: 0, approved: 0, without: 0 });
  });

  it("takes a day out when a holiday is added after it, and brings it back when the holiday goes", () => {
    const leave = ["2027-10-18", "2027-10-19", "2027-10-20"].map((d) => at(d, { approved: true }));
    expect(absenceFigures(leave, [], TODAY).approved).toBe(3);
    expect(absenceFigures(leave, [holiday("2027-10-19")], TODAY)).toEqual({ away: 2, approved: 2, without: 0 });
    // a holiday that stood inside the leave when it was approved: its row is there, so the day counts once it is off the list
    expect(absenceFigures(leave, [holiday("2027-10-19", "2027-10-20")], TODAY).away).toBe(1);
    expect(absenceFigures(leave, [], TODAY).away).toBe(3);
  });

  it("does not count a weekend, or a day that has not come", () => {
    const rows = [at("2027-10-23"), at("2027-10-24"), at("2027-10-26", { approved: true }), at(TODAY)];
    expect(counted(rows, [], TODAY)).toEqual([at(TODAY)]);
    expect(absenceFigures(rows, [], TODAY).away).toBe(1);
    expect(absenceFigures(rows, [], "2027-10-26").away).toBe(2);
  });
});

describe("the day of an absence", () => {
  const on = { year: { from: "2027-04-01", to: "2028-03-31" }, holidays: [holiday("2027-10-20")], today: TODAY };
  it.each([
    [TODAY, null],
    ["2027-04-01", null],
    ["2027-10-26", /to come/],
    ["2027-03-31", /school year/],
    ["2027-10-23", /weekend/],
    ["2027-10-20", /holiday/],
  ])("%s", (day, refused) => {
    if (refused) expect(dayRefusal(day, on)).toMatch(refused);
    else expect(dayRefusal(day, on)).toBeNull();
  });
});
