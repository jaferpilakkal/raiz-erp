import { describe, expect, it } from "vitest";
import { renderSlipsPdf } from "../pdf/slip";
import { SLIP_TEMPLATE, slipFileName, slipOf, type SlipLine } from "../slip";

// Omar's slip as H8 draws it (fictional).
const omar: SlipLine = {
  pay: 5000_00,
  net: 4200_00,
  carried: 0,
  snapshot: {
    template: SLIP_TEMPLATE,
    institution: { name: "Raiz Learning Centre", logo: null },
    month: "2027-10",
    name: "Omar Example",
    jobTitle: "Teacher, Science",
    joined: "2025-01-15",
    bank: "Example Bank",
    iban: "AE000000000000000000001",
    ministryNo: "12345678901234",
    items: [
      { column: "basic", what: "Basic salary", fils: 3400_00 },
      { column: "allowances", what: "Housing", fils: 1000_00 },
      { column: "allowances", what: "Transport allowance", fils: 600_00 },
      { column: "advance", what: "Advance of 14 Oct 2027", how: "part 1 of 1", fils: -800_00 },
    ],
  },
};

describe("slipOf", () => {
  it("reads as H8 draws it", () => {
    const s = slipOf(omar);
    expect(s.month).toBe("Oct 2027");
    expect(s.facts).toEqual([
      ["Name", "Omar Example"],
      ["Job title", "Teacher, Science"],
      ["Joined", "15 Jan 2025"],
      ["Paid to", "AE00 … 0001"],
    ]);
    expect(s.pay.map((l) => [l.label, l.value])).toEqual([
      ["Basic salary", "3,400.00"],
      ["Housing allowance", "1,000.00"],
      ["Transport allowance", "600.00"],
    ]);
    expect(s.total).toBe("5,000.00");
    expect(s.off).toEqual([{ label: "Advance of 14 Oct 2027", note: "part 1 of 1", value: "−800.00" }]);
    expect(s.net).toBe("4,200.00");
  });

  it("says when somebody is paid by hand, and adds up when more is taken off than the pay", () => {
    const s = slipOf({ ...omar, pay: 0, net: 0, carried: -100_00, snapshot: { ...omar.snapshot, ministryNo: null } });
    expect(s.facts.at(-1)).toEqual(["Paid to", "by hand"]);
    expect(s.pay.at(-1)).toMatchObject({ label: "More than the pay: comes off next month", value: "100.00" });
  });
});

describe("renderSlipsPdf", () => {
  it("makes one page a person, and refuses a template it does not know", async () => {
    const pdf = (await renderSlipsPdf([omar, omar], null)).toString("latin1");
    expect(pdf.startsWith("%PDF")).toBe(true);
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(2);
    expect(() => renderSlipsPdf([{ ...omar, snapshot: { ...omar.snapshot, template: "slip-v9" } }], null)).toThrow("slip-v9"); // prettier-ignore
  });
  it("names the file after the person, or the month", () => {
    expect(slipFileName([omar])).toBe("Salary-slip-Omar-Example-2027-10.pdf");
    expect(slipFileName([omar, omar])).toBe("Salary-slips-2027-10.pdf");
  });
});
