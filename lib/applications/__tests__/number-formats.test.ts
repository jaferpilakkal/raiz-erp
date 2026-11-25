import { describe, expect, it } from "vitest";
import {
  admissionNoFormat,
  creditNoteFormat,
  receiptNoFormat,
  renderNumber,
  sameFormat,
} from "@/lib/applications/admission-no";

const ok = (schema: typeof receiptNoFormat, f: string) => schema.safeParse(f).success;

describe("receipt and credit-note number formats (P2.7, ADR-027, plan M10 decision 3)", () => {
  it("{T} is accepted once in a receipt format", () => {
    expect(receiptNoFormat.parse(" rlc-t{t}-{yyyy}-{nnnn} ")).toBe("RLC-T{T}-{YYYY}-{NNNN}");
    expect(ok(receiptNoFormat, "RZG/{YY}/{T}/{NNN}")).toBe(true);
  });
  it("{T} is refused twice, in a credit-note format and in an admission format", () => {
    expect(ok(receiptNoFormat, "RLC-T{T}-{T}-{YYYY}-{NNNN}")).toBe(false);
    expect(ok(creditNoteFormat, "RLC-CN{T}-{YYYY}-{NNNN}")).toBe(false);
    expect(ok(admissionNoFormat, "RZ-{T}-{YYYY}-{NNN}")).toBe(false);
    expect(ok(creditNoteFormat, "RLC-CN-{YYYY}-{NNNN}")).toBe(true);
  });
  it("a money format needs the year once and exactly one counter", () => {
    for (const schema of [receiptNoFormat, creditNoteFormat]) {
      expect(ok(schema, "RLC-T1-{NNNN}")).toBe(false); // no year
      expect(ok(schema, "RLC-{YYYY}-{YY}-{NNNN}")).toBe(false);
      expect(ok(schema, "RLC-{YYYY}")).toBe(false); // no counter
      expect(ok(schema, "RLC-{YYYY}-{NN}-{NNNN}")).toBe(false); // two counters
      expect(ok(schema, "RLC {YYYY}-{NNNN}")).toBe(false);
      expect(ok(schema, "RLC-{YY}-{N}")).toBe(true);
    }
    expect(receiptNoFormat.safeParse("RLC-T{T}-{NNNN}").error!.issues[0].message).toContain("year");
  });
  it("refuses a format whose year-2099, Term 3, 999999 number breaks the 40-character rule", () => {
    const at40 = `${"A".repeat(29)}{T}{YYYY}{N}`; // 29 + 1 + 4 + 6 = 40 characters
    expect(ok(receiptNoFormat, at40)).toBe(true);
    expect(ok(receiptNoFormat, `A${at40}`)).toBe(false); // 41
    expect(ok(creditNoteFormat, `${"A".repeat(31)}{YYYY}{N}`)).toBe(false); // 41
    expect(ok(receiptNoFormat, "-{YYYY}-{NNNN}")).toBe(false); // must start with a letter or digit
  });
});

describe("sameFormat: one numbering, the counter width aside (decision 4)", () => {
  it("holds for the same format in another case or counter width", () => {
    expect(sameFormat("RLC-{YYYY}-{NNN}", "rlc-{YYYY}-{NNNN}")).toBe(true);
    expect(sameFormat("RLC-T{T}-{YYYY}-{NNNN}", " RLC-T{T}-{YYYY}-{N} ")).toBe(true);
  });
  it("does not hold across prefixes or year forms", () => {
    expect(sameFormat("RLC-{YYYY}-{NNN}", "RZG-{YYYY}-{NNN}")).toBe(false);
    expect(sameFormat("RLC-{YYYY}-{NNN}", "RLC-{YY}-{NNN}")).toBe(false);
  });
});

describe("renderNumber", () => {
  it("fills the year, the term and the padded counter", () => {
    expect(renderNumber("RLC-T{T}-{YYYY}-{NNNN}", 2027, 2, 1)).toBe("RLC-T2-2027-0001");
    expect(renderNumber("RLC-CN-{YY}-{NNNN}", 2027, 1, 12345)).toBe("RLC-CN-27-12345");
  });
  it("is null past the 40-character limit", () => {
    const f = `${"A".repeat(29)}{T}{YYYY}{N}`;
    expect(renderNumber(f, 2027, 3, 999999)).toBe(`${"A".repeat(29)}32027999999`);
    expect(renderNumber(f, 2027, 3, 1000000)).toBeNull();
  });
});
