// The Export of every Accounts list: the list as its screen shows it, as CSV, Excel or PDF, recorded in export_log.
import type { Side } from "@/lib/books/forms";
import { entryLabel } from "@/lib/books/kinds";
import { AGES, owedRows } from "@/lib/books/owed";
import { BASES, ON_A_DAY, REPORTS, TICKS, type ReportName } from "@/lib/books/reports";
import { entriesList, entryFilters } from "@/lib/db/books/entries";
import { bookOf, owedItems } from "@/lib/db/books/owed";
import { closedDays, reportOf } from "@/lib/db/books/reports";
import type { BooksOf, Started } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";
import { exportLog } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { filsCell, renderList, type Cell, type ExportFormat } from "@/lib/export";
import { formatDate, formatDateTime, formatFils, formatMonth } from "@/lib/format";
import { parseAge, parseBookQuery, parseEntryFilters, parseReportQuery } from "@/lib/validators/books";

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

const ticked = (tick?: keyof typeof TICKS) => tick && `VAT on the expense: ${TICKS[tick]}`;
const period = (month: string | null) => (month ? formatMonth(month) : "All months");
const named = (side: Side[]) =>
  side.length === 1 ? side[0].name : side.map((s) => `${s.name} ${formatFils(s.fils)}`).join("; ");

const entries: List = async (of, q, today, w) => {
  const f = parseEntryFilters(q, today);
  const [rows, offered] = await Promise.all([entriesList(db(), of.id, f), entryFilters(db(), of.id, today)]);
  const label = (id?: string) => [...offered.categories, ...offered.accounts].find((o) => o.value === id)?.label;
  return {
    title: "Entries",
    filters: [period(f.month), label(f.category), label(f.account), f.who, ticked(f.tick)],
    chosen: f,
    columns: ["Date", "Bill / invoice date", "What", "Details", "Person or supplier", "Where it went", "Where it came from", "Amount", "Note", "Saved by", "Saved at"], // prettier-ignore
    rows: [
      ...rows.map((e) => [
        w.date(e.date),
        w.date(e.invoiceDate),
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
      ...(f.tick
        ? [["Total spent", "", "", "", "", "", "", w.fils(rows.reduce((sum, e) => sum + e.spent, 0)), "", "", ""]]
        : []),
    ],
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

/** A report as its screen shows it; the closed days name each box beside its difference. */
async function reportList(report: ReportName, of: Started[], q: Query, today: string, w: Write): Promise<Listed> {
  const asked = parseReportQuery(q, today, of);
  const { from, to, on, basis, withoutVat, tick } = asked;
  const day = ON_A_DAY.includes(report);
  const days = day ? `On ${formatDate(on)}` : `${formatDate(from)} to ${formatDate(to)}`;
  const profit = report === "profit-and-loss";
  const title = profit ? `${REPORTS[report]}, by ${BASES[basis].toLowerCase()}` : REPORTS[report];
  const filters = profit ? [days, withoutVat ? "VAT excluded" : "VAT included", ticked(tick)] : [days];
  const chosen = day ? { on } : { from, to, ...(profit && { basis, withoutVat: withoutVat || undefined, tick }) };
  if (report === "day-close-history")
    return {
      title,
      filters,
      chosen,
      columns: ["Institution", "Day", "Closed by", "Box", "Difference", "Reason"],
      rows: (await closedDays(db(), of, asked)).flatMap((d) =>
        (d.differences.length ? d.differences : [{ box: "", fils: 0, reason: "" }]).map((b) => [
          d.institution,
          w.date(d.day),
          d.closedBy,
          b.box,
          w.fils(b.fils),
          b.reason,
        ]),
      ),
    };
  const { columns, rows } = await reportOf(db(), report, of, asked);
  return {
    title,
    filters,
    chosen,
    columns: ["AED", ...columns],
    rows: rows.flatMap((r, i) => [
      // each heading over its lines
      ...(r.group && r.group !== rows[i - 1]?.group ? [[r.group, ...columns.map(() => "")]] : []),
      [r.label, ...(r.text ?? r.fils.map((f) => (f === null ? "" : w.fils(f))))],
    ]),
  };
}

const LISTS = {
  entries,
  "owed-to-the-school": owed("owed_to", "Owed to the school"),
  "owed-by-the-school": owed("owed_by", "Owed by the school"),
  book,
} satisfies Record<string, List>;
export type BooksList = keyof typeof LISTS;
export const isBooksList = (name: string): name is BooksList => Object.hasOwn(LISTS, name);

const writeAs = (format: ExportFormat): Write => ({
  date: (d) => (d && format === "pdf" ? formatDate(d) : (d ?? "")),
  fils: (n) => filsCell(n, format),
});

/** The list as a file; null when what it is about is not in these books. */
export async function exportList(
  actorId: string,
  list: BooksList,
  of: BooksOf,
  q: Query,
  today: string,
  format: ExportFormat,
): Promise<Buffer | null> {
  const made = await LISTS[list](of, q, today, writeAs(format));
  return made && fileOf(actorId, list, [of], made, format);
}

/** A report of one institution's books, or of all together, as a file; null when none of them has started. */
export async function exportReport(
  actorId: string,
  report: ReportName,
  of: Started[],
  q: Query,
  today: string,
  format: ExportFormat,
): Promise<Buffer | null> {
  if (!of.length) return null;
  return fileOf(actorId, report, of, await reportList(report, of, q, today, writeAs(format)), format);
}

async function fileOf(actorId: string, name: string, of: BooksOf[], made: Listed, format: ExportFormat) {
  const { title, filters, chosen, columns, rows } = made;
  const file = await renderList(format, {
    title,
    filters: [of.map((i) => i.name).join(" and "), ...filters].filter((x): x is string => !!x),
    columns,
    rows,
  });
  await withActor(actorId, "export", (tx) =>
    tx.insert(exportLog).values({
      actorUserId: actorId,
      what: `book_${name.replaceAll("-", "_")}`,
      filters: {
        ...chosen,
        ...(of.length > 1 ? { institutionIds: of.map((i) => i.id) } : { institutionId: of[0].id }),
        format,
      },
      rowCount: rows.length,
    }),
  );
  return file;
}
