import { describe, expect, it } from "vitest";
import { wayBack } from "../way-back";

const FAMILY = "/families/11111111-1111-4111-8111-111111111111";

describe("where a student's record leads back to", () => {
  it("the division it was opened from, with its year, institution and grade", () => {
    const from = "/divisions?institution=i1&grade=g1&year=2026-2027&division=d1";
    expect(wayBack(from)).toEqual({ href: from, label: "Divisions" });
  });
  it("a family's record", () => {
    expect(wayBack(FAMILY)).toEqual({ href: FAMILY, label: "Family" });
  });
  it("only what those pages keep: anything else in the address is dropped", () => {
    expect(wayBack("/divisions?division=d1&next=https://example.test#x")?.href).toBe("/divisions?division=d1");
    expect(wayBack(`${FAMILY}?add=1`)?.href).toBe(FAMILY);
  });
  it("never a free address", () => {
    for (const from of [
      undefined,
      ["/divisions"],
      "",
      "divisions",
      "https://example.test/divisions",
      "//example.test/divisions",
      "/\\example.test/divisions",
      "/accounts",
      "/families/not-an-id",
      `${FAMILY}/more`,
    ])
      expect([from, wayBack(from)]).toEqual([from, null]);
  });
});
