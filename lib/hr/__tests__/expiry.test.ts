import { describe, expect, it } from "vitest";
import { daysLeft, expiryStep, staffNotes, type StaffPapers } from "@/lib/hr/expiry";

// H2's list on Monday 25 October 2027
const TODAY = "2027-10-25";
it.each([
  ["Omar's visa, 15 days", "2027-11-09", 15, "30"],
  ["Sara's contract, 54 days", "2027-12-18", 54, "60"],
  ["its own last day", "2027-10-25", 0, "30"],
  ["yesterday", "2027-10-24", -1, "expired"],
  ["61 days", "2027-12-25", 61, null],
])("%s", (_, expires, left, step) => {
  expect(daysLeft(TODAY, expires)).toBe(left);
  expect(expiryStep(TODAY, expires)).toBe(step);
});

describe("what the staff list says of a person", () => {
  const id = { kind: "emirates_id" as const, expiresOn: "2029-02-02" };
  it.each<[string[], Partial<StaffPapers>]>([
    [[], {}],
    [["Visa, 15 days"], { files: [id, { kind: "visa", expiresOn: "2027-11-09" }] }],
    [["Contract, 54 days"], { contractEnds: "2027-12-18" }],
    [["Emirates ID expired"], { files: [{ kind: "emirates_id", expiresOn: "2027-10-20" }] }],
    [["no Emirates ID yet"], { files: [] }],
    [["no ministry number yet"], { ministryNo: null }],
    [["Visa, last day today"], { files: [id, { kind: "visa", expiresOn: TODAY }] }],
    [
      ["Passport expired", "Visa, 1 day"],
      { files: [id, { kind: "visa", expiresOn: "2027-10-26" }, { kind: "passport", expiresOn: "2027-01-01" }] },
    ],
  ])("%o", (texts, p) => {
    const notes = staffNotes({ files: [id], contractEnds: null, ministryNo: "00000000000001", ...p }, TODAY);
    expect(notes.map((n) => n.text)).toEqual(texts);
  });
});
