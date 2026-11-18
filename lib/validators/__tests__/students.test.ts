import { describe, expect, it } from "vitest";
import { changeStatusInput, parseStudentFilters } from "@/lib/validators/students";

const ID = "22222222-2222-4222-8222-222222222222";

describe("screen 12 filters", () => {
  it("reads the year, institution, grade or division, status and search; ignores anything else", () => {
    expect(
      parseStudentFilters({ year: ID, institution: ID, class: `division:${ID}`, status: "withdrawn", q: " Rahman " }),
    ).toEqual({ year: ID, institutionId: ID, divisionId: ID, status: "withdrawn", q: "Rahman" });
    expect(parseStudentFilters({ class: `grade:${ID}` })).toEqual({ gradeId: ID });
    expect(
      parseStudentFilters({ year: "x", institution: "1; drop", class: `room:${ID}`, status: "submitted", q: "" }),
    ).toEqual({});
    const notUuid = "0".repeat(36); // 36 characters of the right alphabet, but no uuid: Postgres would refuse it
    expect(parseStudentFilters({ class: `grade:${notUuid}` })).toEqual({});
    expect(parseStudentFilters({ class: `division:${"-".repeat(36)}` })).toEqual({});
  });
});

describe("Change status input", () => {
  const base = { id: ID, version: "3", status: "completed", effectiveDate: "2027-03-31" };
  it("takes Completed without a reason and Withdrawn only with one; never Enrolled or Approved", () => {
    expect(changeStatusInput.parse({ ...base, reason: "" })).toMatchObject({ version: 3, reason: null });
    expect(changeStatusInput.safeParse({ ...base, status: "withdrawn", reason: " " }).success).toBe(false);
    expect(changeStatusInput.safeParse({ ...base, status: "enrolled" }).success).toBe(false);
    expect(changeStatusInput.safeParse({ ...base, status: "approved" }).success).toBe(false);
    expect(changeStatusInput.safeParse({ ...base, effectiveDate: "" }).success).toBe(false);
  });
});
