import { entryLabel } from "@/lib/books/kinds";
import type { Side } from "@/lib/books/forms";
import { entriesList, entryFilters } from "@/lib/db/books/entries";
import type { BooksOf } from "@/lib/db/books/scope";
import { db } from "@/lib/db/client";
import { exportLog } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { filsCell, renderList, type ExportFormat } from "@/lib/export";
import { formatDate, formatDateTime, formatFils, formatMonth } from "@/lib/format";
import type { EntryFilters } from "@/lib/validators/books";

const named = (side: Side[]) =>
  side.length === 1 ? side[0].name : side.map((s) => `${s.name} ${formatFils(s.fils)}`).join("; ");

/** The Export of Entries (A3): the filtered list, one line per entry with both its sides, recorded in export_log. */
export async function exportEntries(
  actorId: string,
  of: BooksOf,
  f: EntryFilters,
  today: string,
  format: ExportFormat,
): Promise<Buffer> {
  const [rows, offered] = await Promise.all([entriesList(db(), of.id, f), entryFilters(db(), of.id, today)]);
  const label = (id?: string) => [...offered.categories, ...offered.accounts].find((o) => o.value === id)?.label;
  const file = await renderList(format, {
    title: "Entries",
    filters: [
      of.name,
      f.month ? formatMonth(f.month) : "All months",
      label(f.category),
      label(f.account),
      f.who,
    ].filter((x): x is string => !!x),
    columns: ["Date", "What", "Details", "Person or supplier", "Where it went", "Where it came from", "Amount", "Note", "Saved by", "Saved at"], // prettier-ignore
    rows: rows.map((e) => [
      format === "pdf" ? formatDate(e.date) : e.date,
      `${entryLabel(e.kind)}${e.late ? " (late)" : ""}${e.reversedOn ? " (reversed)" : ""}`,
      e.what,
      e.who.join(", "),
      named(e.to),
      named(e.from),
      filsCell(e.fils, format),
      e.note ?? "",
      e.savedBy,
      formatDateTime(e.savedAt),
    ]),
  });
  await withActor(actorId, "export", (tx) =>
    tx.insert(exportLog).values({
      actorUserId: actorId,
      what: "book_entries",
      filters: { ...f, institutionId: of.id, format },
      rowCount: rows.length,
    }),
  );
  return file;
}
