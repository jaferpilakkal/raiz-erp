// The Export of every Accounts list: the list as its screen shows it, as CSV, Excel or PDF, recorded in export_log.
import type { Side } from "@/lib/books/forms";
import { entryLabel } from "@/lib/books/kinds";
import { AGES, owedRows } from "@/lib/books/owed";
import { entriesList, entryFilters } from "@/lib/db/books/entries";
import { bookOf, owedItems } from "@/lib/db/books/owed";
import type { BooksOf } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";
import { exportLog } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { filsCell, renderList, type Cell, type ExportFormat } from "@/lib/export";
import { formatDate, formatDateTime, formatFils, formatMonth } from "@/lib/format";
import { parseAge, parseBookQuery, parseEntryFilters } from "@/lib/validators/books";

export type Query = Record<string, string | string[] | undefined>;
type Listed = {
  title: string;
  /** Under the title on paper; the institution's name goes first by itself. */
  filters: (string | null | undefined)[];
  /** What export_log keeps of the choice. */
  chosen: object;
  columns: string[];
  rows: Cell[][];
};
/** A date and an amount as the format wants them: a spreadsheet's own, or as the screen writes them on paper. */
type Write = { date: (d: string | null) => string; fils: (n: number) => Cell };
type List = (of: BooksOf, q: Query, today: string, w: Write) => Promise<Listed | null>;

const period = (month: string | null) => (month ? formatMonth(month) : "All months");
const named = (side: Side[]) =>
  side.length === 1 ? side[0].name : side.map((s) => `${s.name} ${formatFils(s.fils)}`).join("; ");

const entries: List = async (of, q, today, w) => {
  const f = parseEntryFilters(q, today);
  const [rows, offered] = await Promise.all([entriesList(db(), of.id, f), entryFilters(db(), of.id, today)]);
  const label = (id?: string) => [...offered.categories, ...offered.accounts].find((o) => o.value === id)?.label;
  return {
    title: "Entries",
    filters: [period(f.month), label(f.category), label(f.account), f.who],
    chosen: f,
    columns: ["Date", "What", "Details", "Person or supplier", "Where it went", "Where it came from", "Amount", "Note", "Saved by", "Saved at"], // prettier-ignore
    rows: rows.map((e) => [
      w.date(e.date),
      `${entryLabel(e.kind)}${e.late ? " (late)" : ""}${e.reversedOn ? " (reversed)" : ""}`,
      e.what,
      e.who.join(", "),
      named(e.to),
      named(e.from),
      w.fils(e.fils),
      e.note ?? "",
      e.savedBy,
      formatDateTime(e.savedAt),
    ]),
  };
};

const owed =
  (side: "owed_to" | "owed_by", title: string): List =>
  async (of, q, today, w) => {
    const age = parseAge(q.age);
    const rows = owedRows(await owedItems(db(), of.id, side), today, age);
    return {
      title,
      filters: [`On ${formatDate(today)}`, age && AGES[age]],
      chosen: { age },
      columns: ["Who", "For", "Number", "Since", "Due", "Age", "Amount"],
      rows: [
        ...rows.map((r) => [r.who, r.for, r.reference, w.date(r.openedOn), w.date(r.dueOn), r.age, w.fils(r.fils)]),
        ["Total", "", "", "", "", "", w.fils(rows.reduce((sum, r) => sum + r.fils, 0))],
      ],
    };
  };

const book: List = async (of, q, today, w) => {
  const { of: id, month } = parseBookQuery(q, today);
  const b = id && (await bookOf(db(), of.id, id, month));
  if (!b) return null;
  return {
    title: `Book of ${b.name}`,
    filters: [period(month), b.balanceIs && `Balance: ${b.balanceIs}`],
    chosen: { of: id, month },
    columns: ["Date", "What", "Details", b.holdsMoney ? "In" : "Added", b.holdsMoney ? "Out" : "Taken off", "Balance"],
    rows: [
      ["", "Brought forward", "", "", "", w.fils(b.forward)],
      ...b.rows.map((r) => [
        w.date(r.date),
        r.receipts ? `Fee payments, ${r.receipts} receipts` : entryLabel(r.kind),
        r.receipts ? "" : r.details.join(", "),
        r.fils > 0 ? w.fils(r.fils) : "",
        r.fils < 0 ? w.fils(-r.fils) : "",
        w.fils(r.balance),
      ]),
    ],
  };
};

const LISTS = {
  entries,
  "owed-to-the-school": owed("owed_to", "Owed to the school"),
  "owed-by-the-school": owed("owed_by", "Owed by the school"),
  book,
} satisfies Record<string, List>;
export type BooksList = keyof typeof LISTS;
export const isBooksList = (name: string): name is BooksList => Object.hasOwn(LISTS, name);

/** The list as a file; null when what it is about is not in these books. */
export async function exportList(
  actorId: string,
  list: BooksList,
  of: BooksOf,
  q: Query,
  today: string,
  format: ExportFormat,
): Promise<Buffer | null> {
  const write: Write = {
    date: (d) => (d && format === "pdf" ? formatDate(d) : (d ?? "")),
    fils: (n) => filsCell(n, format),
  };
  const made = await LISTS[list](of, q, today, write);
  if (!made) return null;
  const { title, filters, chosen, columns, rows } = made;
  const file = await renderList(format, {
    title,
    filters: [of.name, ...filters].filter((x): x is string => !!x),
    columns,
    rows,
  });
  await withActor(actorId, "export", (tx) =>
    tx.insert(exportLog).values({
      actorUserId: actorId,
      what: `book_${list.replaceAll("-", "_")}`,
      filters: { ...chosen, institutionId: of.id, format },
      rowCount: rows.length,
    }),
  );
  return file;
}
