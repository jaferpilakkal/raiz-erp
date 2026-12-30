import { describe, expect, it } from "vitest";
import { computeFlags, FLAG_LABEL } from "../flags";

const base = {
  siblingClaimed: false,
  siblingVerdict: null,
  emiratesIdValidTo: "2030-01-01",
  photoPath: "applications/x/photo.jpg",
  duplicate: false,
  recordPhoto: null,
  siblingWaits: false,
  placeMoved: false,
  siblingEmail: false,
};
const today = "2027-03-01";

describe("computeFlags", () => {
  it("has no flags for a clean form", () => expect(computeFlags(base, today)).toEqual([]));
  it("flags an unverified sibling claim, not a decided one", () => {
    expect(computeFlags({ ...base, siblingClaimed: true }, today)).toEqual(["sibling_to_verify"]);
    expect(computeFlags({ ...base, siblingClaimed: true, siblingVerdict: "verified" }, today)).toEqual([]);
    expect(computeFlags({ ...base, siblingClaimed: true, siblingVerdict: "not_eligible" }, today)).toEqual([]);
  });
  it("flags an Emirates ID that expired before today, not one expiring today", () => {
    expect(computeFlags({ ...base, emiratesIdValidTo: "2027-02-28" }, today)).toEqual(["emirates_id_expired"]);
    expect(computeFlags({ ...base, emiratesIdValidTo: today }, today)).toEqual([]);
    expect(computeFlags({ ...base, emiratesIdValidTo: null }, today)).toEqual([]);
  });
  it("flags a missing photo and a duplicate name + date of birth, in a fixed order", () => {
    expect(computeFlags({ ...base, photoPath: null, duplicate: true, siblingClaimed: true }, today)).toEqual([
      "sibling_to_verify",
      "photo_missing",
      "duplicate",
    ]);
  });
  it("reads an answer's photo and sibling from the record, and flags a year that changed since (Y6)", () => {
    const answer = { ...base, photoPath: null, recordPhoto: "students/x/photo.jpg", siblingClaimed: true };
    expect(computeFlags({ ...answer, siblingWaits: true }, today)).toEqual([]);
    expect(computeFlags({ ...answer, placeMoved: true }, today)).toEqual(["sibling_to_verify", "place_moved"]);
  });
  it("flags a verified sibling whose family signs in with another email", () =>
    expect(
      computeFlags({ ...base, siblingClaimed: true, siblingVerdict: "verified", siblingEmail: true }, today),
    ).toEqual(["sibling_email"]));
  it("has a label for every flag", () => {
    expect(Object.keys(FLAG_LABEL).sort()).toEqual([
      "duplicate",
      "emirates_id_expired",
      "photo_missing",
      "place_moved",
      "sibling_email",
      "sibling_to_verify",
    ]);
  });
});
