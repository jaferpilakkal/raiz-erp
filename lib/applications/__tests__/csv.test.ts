import { describe, expect, it } from "vitest";
import { toCsv } from "../csv";
import { newReference } from "../reference";

describe("toCsv", () => {
  it("starts with a byte-order mark, so Excel reads · and — as UTF-8 (UAT finding F2)", () => {
    expect(toCsv([["Baniyas · 330", "—"]])).toBe("\uFEFFBaniyas · 330,—\r\n");
  });
  it("quotes commas, quotes and newlines", () => {
    expect(toCsv([["a,b", 'say "hi"', "x\ny", null, 5]])).toBe('\uFEFF"a,b","say ""hi""","x\ny",,5\r\n');
  });
  it("defuses spreadsheet formulas but leaves plain negative numbers", () => {
    expect(toCsv([['=HYPERLINK("http://evil")', "+1+1", "@SUM(A1)", "-cmd", "-5"]])).toBe(
      '\uFEFF"\'=HYPERLINK(""http://evil"")",\'+1+1,\'@SUM(A1),\'-cmd,-5\r\n',
    );
  });
});

describe("newReference", () => {
  it("looks like A7K2-9QXM and does not repeat", () => {
    const refs = new Set(Array.from({ length: 500 }, newReference));
    expect(refs.size).toBe(500);
    for (const r of refs) expect(r).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  });
});
