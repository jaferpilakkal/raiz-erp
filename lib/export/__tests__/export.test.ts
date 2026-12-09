import { PDFDocument } from "pdf-lib";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { parseFormat, renderList, toXlsx } from "..";
import { layout, ListDocument, listPdf, printed } from "../pdf";
import { unzip, xlsxRows } from "../../../tests/xlsx";

/** Every string a react-pdf tree prints, in order (its primitives are strings, so function components are expanded). */
function texts(node: unknown): string[] {
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (!node || typeof node !== "object") return [];
  const el = node as ReactElement<{ children?: unknown }>;
  return typeof el.type === "function"
    ? texts((el.type as (p: unknown) => unknown)(el.props))
    : texts(el.props?.children);
}

const COLUMNS = ["Student", "Phone", "Pending"];
const ROWS = [
  ["Aisha Rahman", "+971 50 000 0001", 1622],
  ['=HYPERLINK("http://evil")', "@SUM(A1)", 0],
  ["-cmd", "+1+1", null],
];

describe("toXlsx (ADR-041)", () => {
  it("keeps a cell starting = + - or @ as text, never a formula, and numbers as numbers", async () => {
    const files = unzip(await toXlsx(COLUMNS, ROWS));
    const sheet = files["xl/worksheets/sheet1.xml"]!;
    expect(sheet).not.toMatch(/<f[ >]/); // no formula element anywhere
    const strings = [...files["xl/sharedStrings.xml"]!.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) =>
      m[1]!
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&"),
    );
    const cell = (ref: string) => {
      const [, type, value] = new RegExp(`<c r="${ref}"[^>]*?(?: t="(\\w+)")?><v>([^<]*)</v>`).exec(sheet) ?? [];
      return type === "s" ? { text: strings[Number(value)] } : { number: Number(value) };
    };
    expect(cell("A1")).toEqual({ text: "Student" });
    expect(cell("A3")).toEqual({ text: '=HYPERLINK("http://evil")' });
    expect(cell("B3")).toEqual({ text: "@SUM(A1)" });
    expect(cell("A4")).toEqual({ text: "-cmd" });
    expect(cell("B4")).toEqual({ text: "+1+1" });
    expect(cell("C2")).toEqual({ number: 1622 });
    expect(cell("C3")).toEqual({ number: 0 });
    expect(sheet).not.toContain('r="C4"'); // an empty cell is left out
    expect(xlsxRows(await toXlsx(COLUMNS, ROWS))).toEqual([
      COLUMNS,
      ["Aisha Rahman", "+971 50 000 0001", "1622"],
      ['=HYPERLINK("http://evil")', "@SUM(A1)", "0"],
      ["-cmd", "+1+1"],
    ]);
  });
});

describe("listPdf (ADR-041)", () => {
  it("prints the title, the filters line and one row per record", () => {
    const shown = texts(
      ListDocument({ title: "Fee accounts", filters: ["Pending", "Grade 3"], columns: COLUMNS, rows: ROWS }),
    );
    expect(shown[0]).toBe("Fee accounts");
    expect(shown).toContain("Pending · Grade 3 · 3 rows");
    for (const h of COLUMNS) expect(shown).toContain(h);
    for (const r of ROWS) expect(shown.filter((t) => t === r[0])).toHaveLength(1);
    expect(shown).toContain("1,622"); // a figure reads as on screen
  });

  it("says so when nothing matches", () => {
    const shown = texts(ListDocument({ title: "Students", filters: [], columns: COLUMNS, rows: [] }));
    expect(shown).toContain("0 rows");
    expect(shown).toContain("Nothing matches these filters.");
  });

  it("prints a cell as paper shows it: amounts, dates and classes; anything else as stored", () => {
    expect([1622, -760, 0, null].map(printed)).toEqual(["1,622", "-760", "0", ""]);
    expect(printed("2027-11-15")).toBe("15 Nov 2027");
    expect(["GRADE-7 · A", "KG-1 · none", "PRE-KG", "GRADE-3"].map(printed)).toEqual([
      "Grade 7 A",
      "KG 1",
      "Pre-KG",
      "Grade 3",
    ]);
    // a note with the same separator, a reference of digits and a phone are nobody's date or class
    for (const kept of ["Refund · Term 2 · paid twice", "20271115", "+971 50 000 0001", "3,730.48"])
      expect(printed(kept)).toBe(kept);
  });

  it("gives every column its longest word and fits the page, setting a wide list smaller rather than cutting it", () => {
    const columns = ["Receipt no.", "Student", { header: "Notes", width: 24 }];
    const text = [["RLC-R-2728-0001", "Mohammed Abdul Rahman Al Hashimi", ""]];
    const { size, widths } = layout(columns, text);
    expect(size).toBe(8.5);
    expect(widths[0]).toBeGreaterThan(15 * 0.6 * size); // the number never breaks, so it has its whole width
    expect(widths[2]).toBeGreaterThan(60); // room to write in
    expect(widths.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(770.01);

    const wide = Array.from({ length: 30 }, (_, i) => `Heading${i}`);
    const fit = layout(wide, [wide.map(() => "RLC-R-2728-0001")]);
    expect(fit.size).toBeLessThan(8.5);
    expect(fit.widths.reduce((a, b) => a + b, 0)).toBeCloseTo(770, 5);
  });

  it("renders A4 landscape", async () => {
    const pdf = await PDFDocument.load(await listPdf("Fee accounts", ["Pending"], COLUMNS, ROWS));
    const { width, height } = pdf.getPage(0).getSize();
    expect([Math.round(width), Math.round(height)]).toEqual([842, 595]);
  });
});

describe("renderList", () => {
  const list = { title: "Students", filters: [], columns: COLUMNS, rows: ROWS };
  it("gives the CSV, an .xlsx or a PDF of the same table", async () => {
    const csv = (await renderList("csv", list)).toString();
    expect(csv.split("\r\n")).toHaveLength(ROWS.length + 2); // the header, the rows, the last line break
    expect(csv).toContain("Aisha Rahman,'+971 50 000 0001,1622"); // toCsv's own formula guard
    expect((await renderList("xlsx", list)).subarray(0, 2).toString()).toBe("PK");
    expect((await renderList("pdf", list)).subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("reads an unknown or missing format as CSV", () => {
    expect([parseFormat("xlsx"), parseFormat("pdf"), parseFormat("exe"), parseFormat(null)]).toEqual([
      "xlsx",
      "pdf",
      "csv",
      "csv",
    ]);
  });
});
