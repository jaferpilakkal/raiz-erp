import { describe, expect, it } from "vitest";
import { parseFilters } from "@/lib/applications/filters";

const ID = "33333333-3333-4333-8333-333333333333";

describe("parseFilters (Submissions): opens on Submitted (the owner, 9 Dec 2026)", () => {
  it("no status, a blank or an unknown one is Submitted", () => {
    expect(parseFilters({})).toEqual({ status: "submitted" });
    expect(parseFilters({ status: "" })).toEqual({ status: "submitted" });
    expect(parseFilters({ status: "nope" })).toEqual({ status: "submitted" });
  });
  it("`all` is every status; another tab is itself; the other filters read as before", () => {
    expect(parseFilters({ status: "all", sibling: "any" })).toEqual({});
    expect(parseFilters({ status: ["approved", "all"], institution: ID, type: "new", q: "Noor" })).toEqual({
      status: "approved",
      institutionId: ID,
      type: "new",
      q: "Noor",
    });
  });
});
