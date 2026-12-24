import { describe, expect, it } from "vitest";
import { computeChecks, type CheckInput } from "@/lib/applications/checks";

const clean: CheckInput = {
  emiratesIdValidTo: "2029-08-20",
  yearEnd: "2028-03-31", // the year runs 1 April – 31 March (M10)
  duplicate: false,
  photoPath: "applications/x/photo.jpg",
  recordPhoto: null,
  gradeMoved: false,
  siblingClaimed: false,
  siblingVerdict: null,
};
const warnings = (c: CheckInput) =>
  computeChecks(c)
    .filter((x) => !x.ok)
    .map((x) => x.key);

describe("checks panel (requirements §4.4): computed on read, they warn and never block", () => {
  it("a clean form passes all four", () => {
    expect(computeChecks(clean).map((c) => [c.key, c.ok, c.value])).toEqual([
      ["emirates_id", true, "Pass"],
      ["duplicate", true, "None"],
      ["photo", true, "Yes"],
      ["sibling", true, "No claim"],
    ]);
  });
  it("Emirates ID must be valid past the end of the academic year, not just today", () => {
    expect(warnings({ ...clean, emiratesIdValidTo: "2028-03-31" })).toEqual(["emirates_id"]);
    expect(warnings({ ...clean, emiratesIdValidTo: "2028-04-01" })).toEqual([]);
    const missing = computeChecks({ ...clean, emiratesIdValidTo: null })[0];
    expect([missing.ok, missing.value]).toEqual([false, "Not given"]);
    expect(computeChecks({ ...clean, emiratesIdValidTo: "2027-12-01" })[0].value).toBe("Expires 1 Dec 2027");
  });
  it("duplicate, photo and an unverified sibling claim warn", () => {
    expect(warnings({ ...clean, duplicate: true, photoPath: null, siblingClaimed: true })).toEqual([
      "duplicate",
      "photo",
      "sibling",
    ]);
  });
  it("an answer has the photo of the record, and warns once the child goes to another grade", () => {
    expect(warnings({ ...clean, photoPath: null, recordPhoto: "students/x/photo.jpg" })).toEqual([]);
    expect(computeChecks({ ...clean, gradeMoved: true }).at(-1)).toMatchObject({ key: "grade", ok: false });
  });
  it("a decided sibling claim no longer warns", () => {
    expect(computeChecks({ ...clean, siblingClaimed: true, siblingVerdict: "verified" })[3]).toMatchObject({
      ok: true,
      value: "Verified",
    });
    expect(computeChecks({ ...clean, siblingClaimed: true, siblingVerdict: "not_eligible" })[3]).toMatchObject({
      ok: true,
      value: "Not eligible",
    });
  });
});
