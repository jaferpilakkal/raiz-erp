import { describe, expect, it } from "vitest";
import { parseCollectionFilters } from "../collection";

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
