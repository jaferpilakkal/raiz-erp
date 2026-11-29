// The go-live carry-over file (plan M16 decision 2): one CSV in our template, read as text. Pure: no I/O.
export const IMPORT_COLUMNS = [
  "admission_no",
  "receipt_no",
  "received_on",
  "amount",
  "mode",
  "reference",
  "note",
] as const;

/** One sheet receipt as text, with the file line it came from (the header is line 1). */
export type ImportRow = {
  line: number;
  admissionNo: string;
  receiptNo: string;
  receivedOn: string;
  amount: string;
  mode: string;
  reference: string;
  note: string;
};

/** Cells of a CSV: quoted cells may hold commas, line breaks and "" for a quote. Blank lines are dropped. */
function cells(text: string): { line: number; cells: string[] }[] {
  const out: { line: number; cells: string[] }[] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  const endRow = () => {
    row.push(cell);
    if (row.some((c) => c.trim() !== "")) out.push({ line: start, cells: row });
    row = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else {
        if (ch === "\n") line++;
        cell += ch;
      }
    } else if (ch === '"') {
      // a quote opens a cell only at its start; one met mid-cell would swallow the rows after it
      if (cell !== "") throw new Error(`Line ${line} has a quote inside a cell: put the whole cell in quotes.`);
      quoted = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
      line++;
      start = line;
    } else cell += ch;
  }
  if (quoted) throw new Error("The file has a quote that is never closed.");
  endRow();
  return out;
}

/** Reads the template's CSV (a BOM from Excel is dropped); throws a plain message for a wrong header or row. */
export function parseImportCsv(text: string): ImportRow[] {
  const all = cells(text.replace(/^﻿/, ""));
  const head = all[0]?.cells.map((c) => c.trim().toLowerCase()) ?? [];
  if (head.join(",") !== IMPORT_COLUMNS.join(","))
    throw new Error(`The first line must be exactly: ${IMPORT_COLUMNS.join(",")}`);
  return all.slice(1).map(({ line, cells: c }) => {
    if (c.length !== IMPORT_COLUMNS.length)
      throw new Error(`Line ${line} has ${c.length} cells, the template has ${IMPORT_COLUMNS.length}.`);
    const [admissionNo, receiptNo, receivedOn, amount, mode, reference, note] = c.map((x) => x.trim()) as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    return {
      line,
      admissionNo: admissionNo.toUpperCase(),
      receiptNo,
      receivedOn,
      amount,
      mode: mode.toLowerCase(),
      reference,
      note,
    };
  });
}
