import { describe, expect, it } from "vitest";
import { hrNeeds, type HrOpen } from "../needs";

// the drawing's day, H1: Monday 25 Oct 2027
const TODAY = "2027-10-25";
const at = new Date("2027-10-24T08:00:00Z");
const none: HrOpen = {
  institutionId: "i",
  ending: [],
  payroll: null,
  unpaid: [],
  leavers: [],
  toComplete: [],
  leaves: [],
  toFinish: [],
  noAppraisal: [],
};
const lines = (o: Partial<HrOpen>, today = TODAY) => hrNeeds({ ...none, ...o }, today).map((n) => [n.tag, n.text]);
const person = (name: string) => ({ employmentId: name, name: `${name} Example` });

describe("what waits for HR", () => {
  it("reads as the drawing's morning, what is over first", () => {
    expect(
      lines({
        ending: [
          { ...person("Sara"), paper: "contract", on: "2027-12-18" },
          { ...person("Omar"), paper: "visa", on: "2027-11-09" },
          { ...person("Bilal"), paper: "emirates_id", on: "2027-10-20" },
        ],
        payroll: { month: "2027-10", lastWorkingDay: "2027-10-29" },
        leavers: [{ id: "x", name: "Ibrahim Example", lastDay: "2027-10-15", finalizedAt: null }],
        leaves: [
          { id: "2", name: "Yusuf Example", from: TODAY, to: TODAY, half: false, long: false, at },
          { id: "1", name: "Noor Example", from: "2027-10-21", to: "2027-10-22", half: false, long: false, at },
          { id: "3", name: "Sara Example", from: "2027-11-01", to: "2027-12-10", half: false, long: true, at },
        ],
        toFinish: [{ id: "a", name: "Salma Example", filledBy: "Maryam Example", at }],
        noAppraisal: [
          { name: "Bilal Example", last: "2026-10-20", due: "2027-10-20" },
          { name: "Noor Example", last: null, due: "2027-09-01" },
        ],
      }),
    ).toEqual([
      ["Expired", "Bilal Example's Emirates ID ended on 20 Oct 2027"],
      ["4 days", "Finalize the salaries of Oct 2027. The last working day is 29 Oct 2027"],
      ["4 days", "Ibrahim Example's last salary is due by 29 Oct 2027 (left on 15 Oct 2027)"],
      ["To verify", "Leave: Noor Example, 21 Oct 2027 to 22 Oct 2027"],
      ["To verify", "Leave: Yusuf Example, 25 Oct 2027"],
      ["To verify", "Long leave: Sara Example, 1 Nov 2027 to 10 Dec 2027"],
      ["15 days", "Omar Example's visa ends on 9 Nov 2027"],
      ["54 days", "Sara Example's contract ends on 18 Dec 2027"],
      ["To finish", "Salma Example's appraisal, filled in by Maryam Example"],
      ["Due", "No appraisal for a year: Bilal Example (last one 20 Oct 2026), Noor Example (none since joining)"],
    ]);
  });

  it("somebody who moved here waits for their job and salary", () => {
    const moved = { id: "e", name: "Hamza Example", joinedOn: "2027-11-01", at };
    const [need] = hrNeeds({ ...none, toComplete: [moved] }, TODAY);
    expect(need).toMatchObject({ key: "complete:e", tag: "To complete", href: "/hr/staff/e" });
    expect(need.text).toBe("Complete the job and salary of Hamza Example, here from 1 Nov 2027");
  });

  it("a document comes up at 60 days, again at 30 and once it is over, each time as something new", () => {
    const visa = (today: string) =>
      hrNeeds({ ...none, ending: [{ ...person("Omar"), paper: "visa", on: "2027-11-09" }] }, today);
    expect(visa("2027-09-09")).toEqual([]); // 61 days
    const [grey, amber, red] = ["2027-09-10", "2027-10-10", "2027-11-10"].map((d) => visa(d)[0]);
    expect([grey.role, amber.role, red.role]).toEqual(["neutral", "warning", "danger"]);
    expect([grey.at, amber.at, red.at].map((d) => d.toISOString())).toEqual([
      "2027-09-09T20:00:00.000Z",
      "2027-10-09T20:00:00.000Z",
      "2027-11-09T20:00:00.000Z",
    ]);
    expect(new Set([grey.key, amber.key, red.key]).size).toBe(3);
  });

  it("the salaries: late once the month is over, and not paid until Paid is pressed", () => {
    expect(lines({ payroll: { month: "2027-10", lastWorkingDay: "2027-10-29" } }, "2027-11-02")).toEqual([
      ["Late", "Finalize the salaries of Oct 2027. The last working day was 29 Oct 2027"],
    ]);
    expect(
      lines({
        unpaid: [{ month: "2027-10", at }],
        leavers: [{ id: "x", name: "Ibrahim Example", lastDay: "2027-10-15", finalizedAt: at }],
      }),
    ).toEqual([
      ["Not paid", "The salaries of Oct 2027 are not marked Paid yet"],
      ["Not paid", "Ibrahim Example's last salary is not marked Paid yet"],
    ]);
  });

  it("names three of those without an appraisal and counts the rest", () => {
    const many = ["A", "B", "C", "D", "E"].map((name) => ({ name, last: null, due: "2027-10-01" }));
    expect(lines({ noAppraisal: many })[0][1]).toBe(
      "No appraisal for a year: A (none since joining), B (none since joining), C (none since joining) and 2 more",
    );
  });
});
