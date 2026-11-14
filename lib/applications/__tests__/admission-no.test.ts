import { describe, expect, it } from "vitest";
import { admissionNo, nextAdmissionNo } from "@/lib/applications/admission-no";

describe("next free admission number (requirements §5: RZ-<year>-<n>, three digits)", () => {
  it("starts at 001 when the year has no numbers", () => {
    expect(nextAdmissionNo(2027, [])).toBe("RZ-2027-001");
  });
  it("is the highest number of that year plus one, padded", () => {
    expect(nextAdmissionNo(2027, ["RZ-2027-031", "RZ-2027-007", "RZ-2027-030"])).toBe("RZ-2027-032");
  });
  it("ignores other years, legacy formats and near misses", () => {
    expect(nextAdmissionNo(2027, ["RZ-2026-500", "RZ-2027-X1", "RZ-20270-099", "XRZ-2027-090", "RZ-2027-012"])).toBe(
      "RZ-2027-013",
    );
  });
  it("grows past 999 rather than wrapping (requirements §6 Q3)", () => {
    expect(nextAdmissionNo(2027, ["RZ-2027-999"])).toBe("RZ-2027-1000");
  });
});

describe("admission number input", () => {
  it("is stored upper-cased and trimmed, so case cannot slip past the unique indexes", () => {
    expect(admissionNo.parse("  rz-2027-005 ")).toBe("RZ-2027-005");
  });
  it("keeps legacy formats", () => {
    expect(admissionNo.parse("RZ/2019/15")).toBe("RZ/2019/15");
  });
  it("refuses blanks and odd characters", () => {
    for (const bad of ["", "   ", "RZ-2027-005;", "<b>", "RZ 2027 005", "x".repeat(41)])
      expect(admissionNo.safeParse(bad).success, bad).toBe(false);
  });
});
