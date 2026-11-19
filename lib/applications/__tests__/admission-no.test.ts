import { describe, expect, it } from "vitest";
import {
  admissionNo,
  admissionNoFormat,
  DEFAULT_ADMISSION_NO_FORMAT,
  likePattern,
  nextAdmissionNo,
} from "@/lib/applications/admission-no";

const RZ = DEFAULT_ADMISSION_NO_FORMAT; // "RZ-{YYYY}-{NNN}"

describe("next free admission number in an institution's format (ADR-019)", () => {
  it("starts at the starting number when the year has no numbers", () => {
    expect(nextAdmissionNo(RZ, 2027, 1, [])).toBe("RZ-2027-001");
    expect(nextAdmissionNo(RZ, 2027, 45, [])).toBe("RZ-2027-045"); // continuing paper numbering
  });
  it("is the highest number of that year plus one, padded", () => {
    expect(nextAdmissionNo(RZ, 2027, 1, ["RZ-2027-031", "RZ-2027-007", "RZ-2027-030"])).toBe("RZ-2027-032");
  });
  it("a starting number above the numbers used wins; below them it is ignored", () => {
    expect(nextAdmissionNo(RZ, 2027, 100, ["RZ-2027-031"])).toBe("RZ-2027-100");
    expect(nextAdmissionNo(RZ, 2027, 10, ["RZ-2027-031"])).toBe("RZ-2027-032");
  });
  it("ignores other years, other formats and near misses", () => {
    const taken = ["RZ-2026-500", "RZ-2027-X1", "RZ-20270-099", "XRZ-2027-090", "RG-2027-400", "RZ-2027-012"];
    expect(nextAdmissionNo(RZ, 2027, 1, taken)).toBe("RZ-2027-013");
  });
  it("grows past the padding rather than wrapping (requirements §6 Q3)", () => {
    expect(nextAdmissionNo(RZ, 2027, 1, ["RZ-2027-999"])).toBe("RZ-2027-1000");
  });
  it("counts separately for a different format, with its own year form and padding", () => {
    const rg = "RG/{YY}/{NNNN}";
    expect(nextAdmissionNo(rg, 2027, 1, ["RZ-2027-031", "RG/27/0007", "RG/26/0900"])).toBe("RG/27/0008");
  });
  it("a full format suggests nothing rather than a number confirmation would refuse (Codex, PR #26)", () => {
    const full = `${"A".repeat(34)}{N}`; // 40 characters at 999999, 41 at 1000000
    expect(admissionNoFormat.safeParse(full).success).toBe(true);
    expect(nextAdmissionNo(full, 2027, 999999, [])).toBe(`${"A".repeat(34)}999999`);
    expect(nextAdmissionNo(full, 2027, 999999, [`${"A".repeat(34)}999999`])).toBeNull();
  });
  it("a format without a year counts on across years", () => {
    expect(nextAdmissionNo("RLC{NNNNN}", 2028, 1, ["RLC00041", "RLC00007"])).toBe("RLC00042");
  });
});

describe("institution admission-number format", () => {
  it("is upper-cased and trimmed", () => {
    expect(admissionNoFormat.parse(" rz-{yyyy}-{nnn} ")).toBe("RZ-{YYYY}-{NNN}");
  });
  it("takes letters, digits, - and /, one year token at most and exactly one counter", () => {
    for (const good of ["RZ-{YYYY}-{NNN}", "RG/{YY}/{NNNN}", "{N}", "A1-{NNNNNN}"])
      expect(admissionNoFormat.safeParse(good).success, good).toBe(true);
  });
  it("refuses a format with no counter, two counters, two years, unknown tokens or odd characters", () => {
    for (const bad of [
      "",
      "RZ-{YYYY}",
      "RZ-{NNN}-{NN}",
      "{YYYY}{YY}-{NNN}",
      "RZ-{MM}-{NNN}",
      "RZ {NNN}",
      "RZ_{NNN}",
      "{NNNNNNN}",
      "-{NNN}",
      `${"X".repeat(40)}{NNN}`,
    ])
      expect(admissionNoFormat.safeParse(bad).success, bad).toBe(false);
  });
  it("gives the database a LIKE pattern for the year (literals carry no wildcards)", () => {
    expect(likePattern(RZ, 2027)).toBe("RZ-2027-%");
    expect(likePattern("RG/{YY}/{NNNN}", 2027)).toBe("RG/27/%");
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
