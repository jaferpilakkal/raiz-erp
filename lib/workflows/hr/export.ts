// The salary sheet as a file (H8): everybody of a finalized month and every column, recorded in export_log.
import { today } from "@/lib/db/applications";
import { salaryMonths, sheetOf } from "@/lib/db/hr/salaries";
import type { HrOf } from "@/lib/db/hr/scope";
import { exportLog } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { filsCell, renderList, type Cell, type ExportFormat } from "@/lib/export";
import { formatDate, formatMonth } from "@/lib/format";
import { FIGURES } from "@/lib/payroll";

/** Null when the month is not finalized: a draft is never a file. */
export async function exportSheet(
  actorId: string,
  of: HrOf,
  month: string,
  format: ExportFormat,
): Promise<Buffer | null> {
  const run = (await salaryMonths(of.id, today())).runs.find((r) => r.month === month);
  if (!run) return null;
  const rows = await sheetOf(run.id);
  const cells = (of: (key: (typeof FIGURES)[number][0]) => number): Cell[] =>
    FIGURES.map(([key]) => (of(key) || key === "pay" || key === "net" ? filsCell(of(key), format) : ""));
  const date = (d: string) => (format === "pdf" ? formatDate(d) : d);
  const file = await renderList(format, {
    title: `Salaries of ${formatMonth(month)}`,
    filters: [
      of.name,
      `Finalized on ${formatDate(run.finalizedOn)}`,
      run.paidOn ? `Paid on ${formatDate(run.paidOn)}` : "Not paid yet",
    ],
    columns: ["Who", "Job title", "Joined", ...FIGURES.map(([, header]) => header), "Paid by", "Bank", "IBAN"],
    rows: [
      ...rows.map((r) => [r.name, r.jobTitle, date(r.joinedOn), ...cells((k) => r.line[k]), ...(r.byHand ? ["By hand", "", ""] : ["Bank file", r.bank ?? "", r.iban ?? ""])]), // prettier-ignore
      [`${rows.length} ${rows.length === 1 ? "person" : "people"}`, "", "", ...cells((k) => rows.reduce((s, r) => s + r.line[k], 0)), "", "", ""], // prettier-ignore
    ],
  });
  await withActor(actorId, "export", (tx) =>
    tx.insert(exportLog).values({
      actorUserId: actorId,
      what: "salaries",
      filters: { institutionId: of.id, month, format },
      rowCount: rows.length,
    }),
  );
  return file;
}
