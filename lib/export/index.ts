// A list's export in three formats (ADR-041, requirements P2.12): the CSV as before, an .xlsx and an A4 PDF of the
// same table. No I/O beyond building the file: who may export what, and the export_log row, are the workflows'.
import writeXlsx from "write-excel-file/node";
import { toCsv } from "@/lib/applications/csv";
import { formatFils } from "@/lib/format";
import type { ExportFormat } from "./formats";

export type Cell = string | number | null;
/** A column by its heading; `width` (in characters) sets the PDF's room when the values do not (an empty Notes column). */
export type ListColumn = string | { header: string; width: number };
export type ListExport = { title: string; filters: string[]; columns: ListColumn[]; rows: Cell[][] };

export { FORMAT_LABEL, FORMATS, parseFormat, type ExportFormat } from "./formats";

export const headerOf = (c: ListColumn) => (typeof c === "string" ? c : c.header);
/** The longest value of each column, its heading included: an .xlsx column's width. */
export const longest = (columns: ListColumn[], rows: Cell[][]) =>
  columns.map((c, i) =>
    Math.max(
      typeof c === "string" ? 0 : c.width,
      rows.reduce((n, r) => Math.max(n, String(r[i] ?? "").length), headerOf(c).length),
    ),
  );

/**
 * The table as an .xlsx: a bold heading row that stays in view, every cell a string or a number. A string is written as
 * text whatever it starts with (`=`, `+`, `-`, `@`), so nothing typed into a form can become a formula.
 */
export function toXlsx(columns: string[], rows: Cell[][]): Promise<Buffer> {
  return writeXlsx(
    [
      columns.map((value) => ({ value, type: String, fontWeight: "bold" as const })),
      ...rows.map((r) =>
        r.map((v) =>
          v === null || v === ""
            ? null
            : typeof v === "number"
              ? { value: v, type: Number }
              : { value: v, type: String },
        ),
      ),
    ],
    { columns: longest(columns, rows).map((n) => ({ width: Math.min(n, 48) + 2 })), stickyRowsCount: 1 },
  ).toBuffer();
}

export async function renderList(format: ExportFormat, list: ListExport): Promise<Buffer> {
  const headers = list.columns.map(headerOf);
  if (format === "xlsx") return toXlsx(headers, list.rows);
  if (format === "pdf") return (await import("./pdf")).listPdf(list.title, list.filters, list.columns, list.rows);
  return Buffer.from(toCsv([headers, ...list.rows]));
}

/** Fils in a list: Excel adds up a number, not text; the CSV keeps two decimals without thousands commas, paper has them. */
export function filsCell(fils: number | null, format: ExportFormat): Cell {
  if (fils === null) return "";
  if (format === "xlsx") return fils / 100;
  const text = `${fils < 0 ? "-" : ""}${formatFils(Math.abs(fils))}`; // the sign goes in front of a refund's figures
  return format === "pdf" ? text : text.replaceAll(",", "");
}

const TYPE: Record<ExportFormat, string> = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};
/** The download a route answers with: `<name>.<format>`, never cached. */
export const exportResponse = (body: Buffer, format: ExportFormat, name: string) =>
  new Response(new Uint8Array(body), {
    headers: {
      "content-type": TYPE[format],
      "content-disposition": `attachment; filename="${name}.${format}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
