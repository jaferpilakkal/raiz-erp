import { describe, expect, it } from "vitest";
import { numberPreview } from "@/components/NumberSetting";

// the Masters number preview (stage 10): what shows after "Next:" while a format or first number is typed
const receipt = {
  kind: "receipt" as const,
  format: "RZG-T{T}-{YYYY}-{NNNN}",
  start: "1",
  formatDefault: "RZG-T{T}-{YYYY}-{NNNN}",
  startDefault: 1,
  yearStart: 2027,
  term: 2,
  floor: 1,
  next: "RZG-T2-2027-0001",
};

describe("numberPreview", () => {
  it("shows the server's next while nothing changed", () => {
    expect(numberPreview(receipt)).toBe("RZG-T2-2027-0001");
    expect(numberPreview({ ...receipt, format: " rzg-t{t}-{yyyy}-{nnnn} " })).toBe("RZG-T2-2027-0001");
    expect(numberPreview({ ...receipt, next: null })).toBe("No numbers left in this format: set a longer one.");
  });

  it("shows nothing without an academic year", () => {
    expect(numberPreview({ ...receipt, yearStart: null })).toBeNull();
  });

  it("works out a changed receipt format, never below the counter already used", () => {
    expect(numberPreview({ ...receipt, format: "R-{YYYY}-{NNN}" })).toBe("R-2027-001");
    expect(numberPreview({ ...receipt, start: "50" })).toBe("RZG-T2-2027-0050");
    // 120 receipts already given: a first number of 5 cannot bring the counter back
    expect(numberPreview({ ...receipt, start: "5", floor: 121 })).toBe("RZG-T2-2027-0121");
    expect(numberPreview({ ...receipt, start: "", floor: 1, format: "R-{YYYY}-{NNN}" })).toBe("R-2027-001");
  });

  it("refuses to preview a format the server would refuse", () => {
    expect(numberPreview({ ...receipt, format: "RLC-{NNNN}" })).toBe("No valid number yet"); // no year
    expect(numberPreview({ ...receipt, format: "R-{YYYY}-{NNN}-{NN}" })).toBe("No valid number yet"); // two counters
    const credit = {
      ...receipt,
      kind: "creditNote" as const,
      formatDefault: "CN-{YYYY}-{NNNN}",
      format: "CN-{YYYY}-{NNNN}",
    };
    expect(numberPreview({ ...credit, format: "CN-{T}-{YYYY}-{NNNN}" })).toBe("No valid number yet"); // no {T}
    expect(numberPreview({ ...credit, format: "CN2-{YYYY}-{NNNN}" })).toBe("CN2-2027-0001");
  });

  it("previews an admission number only as saved", () => {
    const adm = {
      ...receipt,
      kind: "admissionNo" as const,
      formatDefault: "RZ-{YYYY}-{NNN}",
      format: "RZ-{YYYY}-{NNN}",
      next: "RZ-2027-044",
    };
    expect(numberPreview(adm)).toBe("RZ-2027-044");
    expect(numberPreview({ ...adm, start: "5" })).toBeNull();
    expect(numberPreview({ ...adm, format: "RZ-{YYYY}-{NNNN}" })).toBeNull();
  });
});
