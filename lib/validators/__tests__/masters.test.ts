import { describe, expect, it } from "vitest";
import { ROLES } from "@/lib/authz";
import { feeTableInput, formToObject, institutionInput, receiptSettingsInput, staffAccessInput } from "../masters";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const form = (entries: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
};

describe("formToObject", () => {
  it("nests dotted field names and drops Next.js internals", () => {
    expect(
      formToObject(
        form([
          ["amount.a.b", "5"],
          ["name", "x"],
          ["$ACTION_ID_1", ""],
        ]),
      ),
    ).toEqual({
      amount: { a: { b: "5" } },
      name: "x",
    });
  });
  it("never reaches Object.prototype through a field name", () => {
    formToObject(
      form([
        ["__proto__.polluted", "yes"],
        ["a.constructor.prototype.polluted", "yes"],
      ]),
    );
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("fee table input: whole dirhams, blank means —", () => {
  const parse = (value: string, rereg = "6000") =>
    feeTableInput.safeParse(
      formToObject(
        form([
          ["institutionId", A],
          ["academicYearId", B],
          [`tuition.${A}.annualNew`, value],
          [`tuition.${A}.annualRereg`, rereg],
          [`amount.${A}.${B}`, value],
        ]),
      ),
    );
  it("takes digits as whole dirhams", () => {
    expect(parse("6500").data).toMatchObject({ tuition: { [A]: { annualNew: 6500 } }, amount: { [A]: { [B]: 6500 } } });
  });
  it.each(["6,500", "6500.5", "-1", "1e3", "abc"])("refuses %s with a plain message", (v) => {
    expect(parse(v).error?.issues[0].message).toBe("Whole dirhams only");
  });
  it("checks numbers passed from code the same way", () => {
    expect(
      feeTableInput.safeParse({ institutionId: A, academicYearId: B, amount: { [A]: { [B]: 6500.5 } } }).success,
    ).toBe(false);
  });
  it("blank amount is null (fee type does not apply)", () => {
    expect(parse("", "").data?.amount[A][B]).toBeNull();
  });
  it("tuition needs both figures or neither", () => {
    expect(parse("", "6000").success).toBe(false);
  });
});

describe("checkbox groups and codes", () => {
  it("ticked roles per institution become a grant each; the Super Admin tick a flag", () => {
    const data = staffAccessInput.parse(
      formToObject(
        form([
          ["userId", A],
          [`grants.${A}.admission_officer`, "on"],
          [`grants.${A}.accountant`, "on"],
          [`grants.${B}.institution_admin`, "on"],
        ]),
      ),
    );
    expect(data.superAdmin).toBe(false);
    expect(data.grants).toEqual([
      { institutionId: A, role: "admission_officer" },
      { institutionId: A, role: "accountant" },
      { institutionId: B, role: "institution_admin" },
    ]);
    expect(staffAccessInput.parse({ userId: A, superAdmin: "on" }).superAdmin).toBe(true);
  });
  it("every role but Super Admin can be ticked per institution, and no other", () => {
    for (const role of ROLES.filter((r) => r !== "super_admin"))
      expect(staffAccessInput.safeParse({ userId: A, grants: { [A]: { [role]: "on" } } }).success).toBe(true);
    expect(staffAccessInput.safeParse({ userId: A, grants: { [A]: { super_admin: "on" } } }).success).toBe(false);
    expect(staffAccessInput.safeParse({ userId: A, grants: { [A]: { driver: "on" } } }).success).toBe(false);
  });
  const numbers = { admissionNoFormat: "RZ-{YYYY}-{NNN}", admissionNoStart: "1" };
  it("short code is upper-cased and letters only", () => {
    expect(institutionInput.parse({ name: "X", shortCode: " rzg ", ...numbers }).shortCode).toBe("RZG");
    expect(institutionInput.safeParse({ name: "X", shortCode: "R1", ...numbers }).success).toBe(false);
  });
  it("the school's phone: a UAE mobile or landline typed any usual way, stored with +971; blank is none", () => {
    const phone = (v?: string) => institutionInput.safeParse({ name: "X", shortCode: "RG", ...numbers, phone: v });
    expect(phone("050 000 0101").data?.phone).toBe("+971500000101");
    expect(phone("+971 2 555 0102").data?.phone).toBe("+97125550102");
    for (const none of ["", "  ", undefined]) expect(phone(none).data?.phone).toBeNull();
    for (const bad of ["50 000 010", "12345", "+44 7700 900000", "call us"])
      expect(phone(bad).success, bad).toBe(false);
  });
  it("admission numbers from the form: the format is checked, the first number is a whole number from 1 (ADR-019)", () => {
    const fields = (format: string, start: string) =>
      formToObject(
        form([
          ["name", "X"],
          ["shortCode", "RG"],
          ["admissionNoFormat", format],
          ["admissionNoStart", start],
        ]),
      );
    expect(institutionInput.parse(fields(" rg/{yy}/{nnnn} ", "45"))).toMatchObject({
      admissionNoFormat: "RG/{YY}/{NNNN}",
      admissionNoStart: 45,
    });
    for (const [format, start] of [
      ["RG-{YYYY}", "1"],
      ["RG-{YYYY}-{NNN}", "0"],
      ["RG-{YYYY}-{NNN}", "1.5"],
      ["RG-{YYYY}-{NNN}", ""],
    ])
      expect(institutionInput.safeParse(fields(format, start)).success, `${format} / ${start}`).toBe(false);
  });
});

// Fictional values only: AE07 0331 2345 6789 0123 456 is the standard example IBAN for the UAE.
describe("receipt settings (F7, plan M10 decision 5)", () => {
  const base = {
    institutionId: A,
    receiptNoFormat: "RLC-T{T}-{YYYY}-{NNNN}",
    creditNoteFormat: "RLC-CN-{YYYY}-{NNNN}",
  };
  const parse = (over: Record<string, unknown>) => receiptSettingsInput.safeParse({ ...base, ...over });
  it("bank fields and the TRN are optional; blank is stored as nothing", () => {
    expect(receiptSettingsInput.parse({ ...base, trn: "", iban: "", bankName: "" })).toMatchObject({
      trn: null,
      iban: null,
      bankName: null,
      bankAccountName: null,
      bankAccountNo: null,
    });
  });
  it("TRN: 15 digits, typed with spaces, stored without", () => {
    expect(parse({ trn: "100 2345 6789 0003" }).data?.trn).toBe("100234567890003");
    expect(parse({ trn: "10023456789000" }).success).toBe(false); // 14
    expect(parse({ trn: "1002345678900031" }).success).toBe(false); // 16
    expect(parse({ trn: "10023456789000A" }).success).toBe(false);
  });
  it("IBAN: AE and 21 digits with valid check digits, typed with spaces, stored compact", () => {
    expect(parse({ iban: "ae07 0331 2345 6789 0123 456" }).data?.iban).toBe("AE070331234567890123456");
    expect(parse({ iban: "AE08 0331 2345 6789 0123 456" }).success).toBe(false); // wrong check digit
    expect(parse({ iban: "GB82 WEST 1234 5698 7654 32" }).success).toBe(false); // another country
    expect(parse({ iban: "AE07 0331 2345 6789 0123 45" }).success).toBe(false); // 20 digits
    expect(parse({ iban: "AE07 0331 2345 6789 0123 4567" }).success).toBe(false); // 22 digits
  });
  it("formats follow the number-format rules; first numbers run 1 to 999999", () => {
    expect(parse({ receiptNoFormat: "RLC-{NNNN}" }).success).toBe(false); // no year
    expect(parse({ creditNoteFormat: "RLC-CN{T}-{YYYY}-{NNNN}" }).success).toBe(false);
    const year = (over: Record<string, string>) =>
      parse({ year: { id: A, receiptStart: "1", creditNoteStart: "1", ...over } });
    expect(year({ receiptStart: "0" }).success).toBe(false);
    expect(year({ creditNoteStart: "1000000" }).success).toBe(false);
    expect(year({ receiptStart: "250" }).data?.year?.receiptStart).toBe(250);
    expect(year({ id: "" }).success).toBe(false); // the first numbers are always a year's
    expect(parse({}).data?.year).toBeUndefined();
  });
});
