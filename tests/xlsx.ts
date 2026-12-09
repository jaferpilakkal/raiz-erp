// Reads an .xlsx a test was handed, without a dependency: the zip's central directory and the sheet's XML.
import { inflateRawSync } from "node:zlib";

/** The files of a zip (an .xlsx) by name, read from its central directory. */
export function unzip(buf: Buffer): Record<string, string> {
  const files: Record<string, string> = {};
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0; n--) {
    const [method, size, nameLen] = [buf.readUInt16LE(p + 10), buf.readUInt32LE(p + 20), buf.readUInt16LE(p + 28)];
    const at = buf.readUInt32LE(p + 42);
    const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
    const raw = buf.subarray(start, start + size);
    files[buf.toString("utf8", p + 46, p + 46 + nameLen)] = (method === 8 ? inflateRawSync(raw) : raw).toString();
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return files;
}

const plain = (xml: string) =>
  xml
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** The first sheet's rows, every cell as text ("" for an empty one), each row as wide as its last filled cell. */
export function xlsxRows(buf: Buffer): string[][] {
  const files = unzip(buf);
  const strings = [...(files["xl/sharedStrings.xml"] ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((si) =>
    [...si[1]!.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => plain(t[1]!)).join(""),
  );
  const column = (ref: string) => [...ref].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  return [...files["xl/worksheets/sheet1.xml"]!.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((row) => {
    const cells: string[] = [];
    for (const [, ref, attrs, value] of row[1]!.matchAll(/<c r="([A-Z]+)\d+"([^>]*)>(?:<v>([^<]*)<\/v>)?/g))
      cells[column(ref!)] = /t="s"/.test(attrs!) ? strings[Number(value)]! : plain(value ?? "");
    return Array.from(cells, (c) => c ?? "");
  });
}

/** A list's cells as a file holds them: text, "" for nothing. */
export const asText = (rows: (string | number | null)[][]) => rows.map((r) => r.map((c) => (c === null ? "" : `${c}`)));

/**
 * A CSV file's rows as a spreadsheet shows them: quotes read, the formula guard's apostrophe dropped, trailing empty
 * cells cut (an .xlsx leaves them out), so a list's CSV and its Excel file compare cell for cell.
 */
export function csvRows(file: string): string[][] {
  const text = file.replace(/^\uFEFF/, "");
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') [cell, i] = [cell + '"', i + 1];
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === "," || (c === "\r" && text[i + 1] === "\n")) {
      rows.at(-1)!.push(cell);
      cell = "";
      if (c === "\r") [i] = [i + 1, rows.push([])];
    } else cell += c;
  }
  rows.pop(); // the file ends with a line break
  return rows.map((r) => {
    const cells = r.map((x) => x.replace(/^'(?=[=+\-@\t\r])/, ""));
    while (cells.at(-1) === "") cells.pop();
    return cells;
  });
}
