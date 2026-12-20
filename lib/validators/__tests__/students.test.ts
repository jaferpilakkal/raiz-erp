import { describe, expect, it } from "vitest";
import { changeStatusInput, parseStudentFilters } from "@/lib/validators/students";

const ID = "22222222-2222-4222-8222-222222222222";

describe("screen 12 filters", () => {
  it("reads the year, institution, grade or division and status; ignores anything else", () => {
    expect(
      parseStudentFilters({ year: "2027-2028", institution: ID, class: `division:${ID}`, status: "withdrawn", q: "" }),
    ).toEqual({ year: "2027-2028", institutionId: ID, divisionId: ID, status: "withdrawn" });
    expect(parseStudentFilters({ class: `grade:${ID}`, status: "all" })).toEqual({ gradeId: ID });
    expect(
      parseStudentFilters({ year: "x", institution: "1; drop", class: `room:${ID}`, status: "submitted", q: "" }),
    ).toEqual({ status: "enrolled" });
    const notUuid = "0".repeat(36); // 36 characters of the right alphabet, but no uuid: Postgres would refuse it
    expect(parseStudentFilters({ class: `grade:${notUuid}`, status: "all" })).toEqual({});
    expect(parseStudentFilters({ class: `division:${"-".repeat(36)}`, status: "all" })).toEqual({});
  });
  it("opens on Enrolled: no status is Enrolled, `all` is every status (the owner, 9 Dec 2026)", () => {
    expect(parseStudentFilters({})).toEqual({ status: "enrolled" });
    expect(parseStudentFilters({ status: "" })).toEqual({ status: "enrolled" });
    expect(parseStudentFilters({ status: "all" })).toEqual({});
    expect(parseStudentFilters({ status: "withdrawn" })).toEqual({ status: "withdrawn" });
  });
  it("a search looks in every status, under the other filters (the owner, 12 Dec 2026)", () => {
    expect(parseStudentFilters({ q: "Rahman" })).toEqual({ q: "Rahman" });
    expect(
      parseStudentFilters({
        year: "2027-2028",
        institution: ID,
        class: `division:${ID}`,
        status: "withdrawn",
        q: " Rahman ",
      }),
    ).toEqual({ year: "2027-2028", institutionId: ID, divisionId: ID, q: "Rahman" });
    expect(parseStudentFilters({ q: "  " })).toEqual({ status: "enrolled" });
  });
});

describe("Change status input", () => {
  const base = { id: ID, version: "3", status: "completed", effectiveDate: "2027-03-31" };
  it("takes Completed and a return (Approved) without a reason, Withdrawn only with one; never Enrolled", () => {
    expect(changeStatusInput.parse({ ...base, reason: "" })).toMatchObject({ version: 3, reason: null });
    expect(changeStatusInput.safeParse({ ...base, status: "withdrawn", reason: " " }).success).toBe(false);
    expect(changeStatusInput.safeParse({ ...base, status: "enrolled" }).success).toBe(false);
    expect(changeStatusInput.safeParse({ ...base, status: "approved" }).success).toBe(true);
    expect(changeStatusInput.safeParse({ ...base, effectiveDate: "" }).success).toBe(false);
  });
});
