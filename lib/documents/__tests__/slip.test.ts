import { describe, expect, it } from "vitest";
import { renderSlipsPdf } from "../pdf/slip";
import { SLIP_TEMPLATE, slipFileName, slipOf, type SlipLine } from "../slip";

const NONE = { letterhead: null, logo: null };
// Omar's slip (fictional).
const omar: SlipLine = {
  pay: 5000_00,
  net: 4200_00,
  carried: 0,
  snapshot: {
    template: SLIP_TEMPLATE,
    institution: { name: "Raiz Learning Centre", logo: null, letterhead: null },
    month: "2027-10",
    name: "Omar Example",
    jobTitle: "Teacher, Science",
    department: "Primary",
    joined: "2025-01-15",
    days: 30,
    bank: "Example Bank",
    iban: "AE000000000000000000001",
    ministryNo: "12345678901234",
    items: [
      { column: "basic", what: "Basic salary", fils: 3400_00 },
      { column: "allowances", what: "Housing", fils: 1000_00 },
      { column: "allowances", what: "Transport allowance", fils: 600_00 },
      { column: "advance", what: "Advance repayment", how: "advance of 14 Oct 2027", fils: -800_00 },
    ],
  },
};

describe("slipOf", () => {
  it("reads as the owner's payslip: earnings beside deductions, gross and net pay, the net in words", () => {
    const s = slipOf(omar);
    expect([s.title, s.left, s.right]).toEqual([
      "PAYSLIP",
      [
        ["Date of joining", "15 Jan 2025"],
        ["Pay period", "Oct 2027"],
        ["Worked days", "30"],
      ],
      [
        ["Employee name", "Omar Example"],
        ["Designation", "Teacher, Science"],
        ["Department", "Primary"],
      ],
    ]);
    expect(s.earnings.map((l) => [l.label, l.value])).toEqual([
      ["Basic salary", "3,400.00"],
      ["Housing allowance", "1,000.00"],
      ["Transport allowance", "600.00"],
    ]);
    expect(s.deductions).toEqual([{ label: "Advance repayment", note: "advance of 14 Oct 2027", value: "800.00" }]);
    expect([s.gross, s.totalDeductions, s.net]).toEqual(["5,000.00", "800.00", "4,200.00"]);
    expect(s.words).toBe("Four thousand two hundred dirhams only");
  });

  it("names a bonus and a deduction, and still adds up when the deductions come to more than the pay", () => {
    const items = [
      { column: "basic", what: "Basic salary", fils: 500_00 },
      { column: "bonus", what: "Open day", fils: 50_50 },
      { column: "deduction", what: "Lost key", fils: -650_50 },
      { column: "arrears", what: "Salary of Sep 2027", how: "30 days, finalized without them", fils: 10_00 },
      { column: "arrears", what: "Leave of 3 Oct 2027", how: "paid after all", fils: -10_00 },
    ] as const;
    const s = slipOf({ ...omar, pay: 0, net: 0, carried: -100_00, snapshot: { ...omar.snapshot, items: [...items] } });
    expect(s.earnings.map((l) => [l.label, l.note, l.value])).toEqual([
      ["Basic salary", null, "500.00"],
      ["Bonus", "Open day", "50.50"],
      ["Arrears", "Salary correction, Sep 2027", "10.00"],
      ["Carried to next month", "the deductions came to more", "100.00"],
    ]);
    expect(s.deductions).toEqual([
      { label: "Deduction", note: "Lost key", value: "650.50" },
      { label: "Arrears", note: "Leave correction, 3 Oct 2027", value: "10.00" },
    ]);
    expect([s.gross, s.totalDeductions, s.net, s.words]).toEqual(["660.50", "660.50", "0.00", "Zero dirhams only"]);
  });
});

describe("renderSlipsPdf", () => {
  it("makes one page a person, and refuses a template it does not know", async () => {
    const pdf = (await renderSlipsPdf([omar, omar], NONE)).toString("latin1");
    expect(pdf.startsWith("%PDF")).toBe(true);
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(2);
    expect(() => renderSlipsPdf([{ ...omar, snapshot: { ...omar.snapshot, template: "slip-v9" } }], NONE)).toThrow("slip-v9"); // prettier-ignore
  });
  it("still prints a slip finalized before the owner's layout (slip-v1)", async () => {
    const institution = { name: omar.snapshot.institution.name, logo: null }; // no letterhead, department or days
    const old = { ...omar, snapshot: { ...omar.snapshot, template: "slip-v1", institution, department: undefined, days: undefined } }; // prettier-ignore
    expect(slipOf(old).left.map(([k]) => k)).toEqual(["Date of joining", "Pay period"]);
    expect(slipOf(old).right.map(([k]) => k)).toEqual(["Employee name", "Designation"]);
    expect((await renderSlipsPdf([old], NONE)).toString("latin1").startsWith("%PDF")).toBe(true);
  });
  it("names the file after the person, or the month", () => {
    expect(slipFileName([omar])).toBe("Salary-slip-Omar-Example-2027-10.pdf");
    expect(slipFileName([omar, omar])).toBe("Salary-slips-2027-10.pdf");
  });
});
