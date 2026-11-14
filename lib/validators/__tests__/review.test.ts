import { describe, expect, it } from "vitest";
import { sameChild } from "@/lib/applications/admission-no";
import { confirmInput, sectionInputs, siblingQuery } from "@/lib/validators/review";
import { formToObject } from "@/lib/validators/masters";

const confirm = {
  version: "1",
  gradeId: "55555555-5555-4555-8555-555555555555",
  admissionType: "new",
  admissionNo: "RZ-2027-001",
  admissionDate: "2026-11-14",
};

describe("review inputs refuse what the database would throw on (M4 review: typed errors, never a 500)", () => {
  it("dates Postgres cannot store (year 0000) are refused", () => {
    expect(confirmInput.safeParse({ ...confirm, admissionDate: "0000-01-01" }).success).toBe(false);
    expect(confirmInput.safeParse(confirm).success).toBe(true);
  });
  it("a version beyond the int4 column is refused", () => {
    expect(confirmInput.safeParse({ ...confirm, version: "2147483648" }).success).toBe(false);
    expect(sectionInputs.father.safeParse({ version: "99999999999", fatherName: "A" }).success).toBe(false);
  });
  it("unknown keys are refused, so a crafted save cannot reach status, scope or the admission number", () => {
    for (const extra of [{ status: "approved" }, { institutionId: confirm.gradeId }, { admissionNo: "RZ-1" }])
      expect(sectionInputs.father.safeParse({ version: "1", fatherName: "A", ...extra }).success).toBe(false);
    expect(confirmInput.safeParse({ ...confirm, status: "approved" }).success).toBe(false);
  });
  it("a NUL in the sibling search is refused", () => {
    expect(siblingQuery.safeParse("Om\u0000ar").success).toBe(false);
  });
});

describe("formToObject", () => {
  it("strips NUL characters (Postgres text cannot hold them)", () => {
    const f = new FormData();
    f.set("fatherName", "Kha\u0000lid");
    expect(formToObject(f).fatherName).toBe("Khalid");
  });
  it("a key that is both a value and a parent (version, version.x, version.x.y) is dropped, not a TypeError", () => {
    const f = new FormData();
    f.set("version", "1");
    f.set("version.x", "2");
    f.set("version.x.y", "3");
    expect(formToObject(f)).toEqual({ version: "1" });
  });
  it("a crafted non-FormData argument gives an empty object, not a TypeError", () => {
    expect(formToObject(42 as unknown as FormData)).toEqual({});
    expect(formToObject(null as unknown as FormData)).toEqual({});
  });
});

describe("sameChild: whose number a re-registration carries", () => {
  const omar = { fullName: "Omar Rahman", dob: "2012-02-10" };
  it("matches the same child, case and spacing aside", () => {
    expect(sameChild(omar, { fullName: "  omar   RAHMAN ", dob: "2012-02-10" })).toBe(true);
  });
  it("warns for a different name or date of birth", () => {
    expect(sameChild(omar, { fullName: "Hana Rahman", dob: "2012-02-10" })).toBe(false);
    expect(sameChild(omar, { fullName: "Omar Rahman", dob: "2019-04-05" })).toBe(false);
  });
});
