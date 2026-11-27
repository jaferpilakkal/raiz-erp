import { describe, expect, it } from "vitest";
import { collectInput, parseCollectionFilters } from "../collection";

const ID = "6b1c1f0e-5a3e-4c55-8d1d-2f3a4b5c6d7e";

describe("parseCollectionFilters", () => {
  it("drops the blanks an All picker sends", () => {
    expect(parseCollectionFilters({ institution: "", grade: "", division: "", term: "", payment: "" })).toEqual({});
  });
  it("reads good values, takes the first of a repeated one, ignores bad ones", () => {
    expect(
      parseCollectionFilters({ institution: ID, payment: "paid", term: "2", grade: "x", division: [ID, "y"] }),
    ).toEqual({ institutionId: ID, payment: "paid", term: 2, divisionId: ID });
    expect(parseCollectionFilters({ term: "4", payment: "nope" })).toEqual({});
  });
});

describe("collectInput amount", () => {
  const ok = { enrolmentId: ID, mode: "cash", receivedOn: "2027-11-15" };
  it("is whole dirhams as typed, like the fee screens", () => {
    for (const good of ["1622", " 350 ", 1622, "9999999"])
      expect(collectInput.safeParse({ ...ok, amount: good }).data?.amount).toBe(Number(good));
    for (const bad of ["1e3", "0x3E8", "1622.0", "-5", "", "0", "10000000", "1,622", 1.5, 0])
      expect(collectInput.safeParse({ ...ok, amount: bad }).success, String(bad)).toBe(false);
  });
});
