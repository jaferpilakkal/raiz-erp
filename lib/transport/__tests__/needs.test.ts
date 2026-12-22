import { describe, expect, it } from "vitest";
import type { FeeYear } from "@/lib/fees/terms";
import { transportNeeds, type Mark, type TransportOpen, type Waiting } from "../needs";

// R1: the lines of Needs action. Monday 25 October 2027; the year from April bills April to June and September to March.
const TODAY = "2027-10-25";
const year: FeeYear = { startDate: "2027-04-01", termMonths: [7, 480, 3584] };
const bits = (...b: number[]) => b.reduce((m, x) => m | (1 << x), 0);

const asked = (over: Partial<Waiting>): Waiting => ({
  id: "r",
  name: "Amal Example",
  kind: "start",
  months: bits(7, 8, 9, 10, 11),
  areaName: "Al Wathba",
  year,
  askedAt: new Date("2027-10-24T08:00:00Z"),
  ...over,
});
const mark = (over: Partial<Mark>): Mark => ({
  enrolmentId: "e",
  name: "Meera Example",
  check: "address",
  on: "2027-10-24",
  villa: "Shamkha, Villa 3",
  yearLabel: "2027-2028",
  coming: false,
  ...over,
});
const needs = (over: Partial<TransportOpen>) =>
  transportNeeds({ institutionId: "i", waiting: [], unassigned: [], marks: [], ...over }, TODAY);

describe("transportNeeds", () => {
  it("is empty when nothing waits", () => expect(needs({})).toEqual([]));

  it("words each kind of request", () => {
    const rows = needs({
      waiting: [asked({}), asked({ kind: "stop", months: bits(8, 9) }), asked({ kind: "skip", months: bits(8, 9) })],
    });
    expect(rows.map((n) => n.note)).toEqual([
      "Asks to start in November, from Al Wathba",
      "Asks to stop from December",
      "Asks to skip December to January",
    ]);
    expect(rows[0]).toMatchObject({ title: "Amal Example", href: "/transport/requests?institution=i" });
  });

  it("puts the students not assigned on one line, with those approved in the week before this one", () => {
    const on = (day: string) => ({ approvedAt: new Date(`${day}T08:00:00Z`) });
    // Monday 18 to Sunday 24 October
    const line = needs({ unassigned: [on("2027-10-17"), on("2027-10-18"), on("2027-10-24"), on("2027-10-25")] })[0]!;
    expect([line.title, line.note]).toEqual(["4 students not assigned", "2 were approved last week"]);
    expect(line.at).toEqual(new Date("2027-10-25T08:00:00Z")); // new again with the newest approval
    expect(needs({ unassigned: [{ approvedAt: null }] })[0]).toMatchObject({
      title: "1 student not assigned",
      note: null,
    });
  });

  it("puts requests first, then not assigned, new addresses and next year's", () => {
    const rows = needs({
      marks: [mark({ enrolmentId: "n", check: "next_year", yearLabel: "2028-2029", coming: true }), mark({})],
      waiting: [asked({})],
      unassigned: [{ approvedAt: null }],
    });
    expect(rows.map((n) => n.key)).toEqual([
      "transport-request:r",
      "unassigned:i",
      "address:e:2027-10-24",
      "next_year:n:2027-10-24",
    ]);
    expect(rows.slice(2).map((n) => [n.title, n.note, n.href])).toEqual([
      [
        "Meera Example has a new address",
        "Shamkha, Villa 3. Saved by the office on 24 Oct 2027. Set the new area",
        "/transport/students/e?institution=i",
      ],
      ["Check next year's transport for Meera Example", "2028–2029", "/transport/students/n?institution=i"],
    ]);
  });

  it("names the year of a new address when it has not begun, and leaves out an empty address", () => {
    const [line] = needs({ marks: [mark({ yearLabel: "2028-2029", coming: true, villa: null })] });
    expect(line!.note).toBe("2028–2029. Saved by the office on 24 Oct 2027. Set the new area");
  });
});
