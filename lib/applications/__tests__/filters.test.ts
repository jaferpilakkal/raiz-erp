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
    expect(parseFilters({ status: ["approved", "all"], institution: ID, type: "new" })).toEqual({
      status: "approved",
      institutionId: ID,
      type: "new",
    });
  });
  it("a search looks in every tab, under the other filters; a blank one is no search (the owner, 12 Dec 2026)", () => {
    expect(parseFilters({ q: "Noor" })).toEqual({ q: "Noor" });
    expect(parseFilters({ status: "approved", institution: ID, type: "new", q: " Noor " })).toEqual({
      institutionId: ID,
      type: "new",
      q: "Noor",
    });
    expect(parseFilters({ status: "approved", q: "  " })).toEqual({ status: "approved" });
  });
  it("a year takes the place of the status; a name that is none is ignored", () => {
    expect(parseFilters({ year: "2028-2029", status: "approved", type: "new", q: "Noor" })).toEqual({
      year: "2028-2029",
      type: "new",
      q: "Noor",
    });
    expect(parseFilters({ year: "2028" })).toEqual({ status: "submitted" });
    expect(parseFilters({ year: "" })).toEqual({ status: "submitted" });
  });
});
