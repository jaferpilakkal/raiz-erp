import { describe, expect, it } from "vitest";
import { feeTableInput, formToObject, institutionInput, staffAccessInput } from "../masters";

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
  it("ticked institutions become an id list", () => {
    const data = staffAccessInput.parse(
      formToObject(
        form([
          ["userId", A],
          ["role", "admission_officer"],
          [`institutions.${A}`, "on"],
          [`institutions.${B}`, "on"],
        ]),
      ),
    );
    expect(data.institutions).toEqual([A, B]);
  });
  const numbers = { admissionNoFormat: "RZ-{YYYY}-{NNN}", admissionNoStart: "1" };
  it("short code is upper-cased and letters only", () => {
    expect(institutionInput.parse({ name: "X", shortCode: " rzg ", ...numbers }).shortCode).toBe("RZG");
    expect(institutionInput.safeParse({ name: "X", shortCode: "R1", ...numbers }).success).toBe(false);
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
