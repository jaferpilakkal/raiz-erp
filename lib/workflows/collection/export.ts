import { visibleInstitutions } from "@/lib/auth/profile";
import type { AuthUser } from "@/lib/authz";
import { collectionList, type CollectionFilters, type CollectionRow } from "@/lib/db/collection";
import { MODE_LABEL, paymentsLog, termsLabel, type PaymentsFilters } from "@/lib/db/payments";
import { exportLog } from "@/lib/db/schema";
import { academicYears } from "@/lib/db/students";
import { withActor } from "@/lib/db/with-actor";
import { renderList, type ExportFormat, type ListExport } from "@/lib/export";
import { amountLabel } from "@/lib/fees/terms";
import { formatClass, formatDate, formatFils, formatPhone, formatYear } from "@/lib/format";

const PAYMENT_LABEL = { pending: "Pending", paid: "Nothing due", overpaid: "Overpaid", all: null } as const;

/** The list's filters in words, for a printed list; a picked institution, grade or division is named from the rows it kept. */
async function pendingFilters(f: CollectionFilters, rows: CollectionRow[], today: string) {
  const year = (await academicYears()).find((y) => y.id === f.yearId)?.label;
  return [
    year && formatYear(year, { ay: true }),
    f.institutionId && (rows[0]?.institutionName ?? "One institution"),
    f.divisionId
      ? rows[0]
        ? formatClass(rows[0].gradeName, rows[0].divisionName)
        : "One division"
      : f.gradeId && (rows[0] ? formatClass(rows[0].gradeName) : "One grade"),
    PAYMENT_LABEL[f.payment ?? "all"],
    f.month ? amountLabel(f.month) : f.term && `Term ${f.term}`,
    `As of ${formatDate(today)}`,
  ].filter((x): x is string => !!x);
}

/**
 * F1's list as a file holds it (ADR-041): the CSV and the Excel file have every term's figures; the PDF is the
 * **call list**: the parents' names and mobiles, the amount due and room for a note. With `f.month` the amount is
 * what is owed up to that month.
 */
export async function pendingExport(
  user: AuthUser,
  f: CollectionFilters,
  today: string,
  format: ExportFormat,
): Promise<ListExport> {
  const { rows } = await collectionList(user, f, today);
  const amount = amountLabel(f.month);
  return format === "pdf"
    ? {
        title: "Fee call list",
        filters: await pendingFilters(f, rows, today),
        columns: [
          "Student",
          "Grade, division",
          "Father",
          "Father's mobile",
          "Mother",
          "Mother's mobile",
          amount,
          { header: "Notes", width: 24 },
        ],
        rows: rows.map((r) => [
          r.studentName,
          formatClass(r.gradeName, r.divisionName),
          r.fatherName,
          r.fatherPhone && formatPhone(r.fatherPhone),
          r.motherName,
          r.motherPhone && formatPhone(r.motherPhone),
          r.pending,
          null,
        ]),
      }
    : {
        title: "Fee accounts",
        filters: [],
        columns: [
          "Student",
          "Admission number",
          "Institution",
          "Grade · Division",
          "Father's name",
          "Father's phone",
          "Mother's name",
          "Mother's phone",
          ...[1, 2, 3].flatMap((n) => [`Term ${n} total`, `Term ${n} paid`, `Term ${n} pending`]),
          amount,
        ],
        rows: rows.map((r) => [
          r.studentName,
          r.admissionNo,
          r.institutionName,
          r.divisionName ? `${r.gradeName} · ${r.divisionName}` : r.gradeName,
          r.fatherName,
          r.fatherPhone,
          r.motherName,
          r.motherPhone,
          // a term not yet due has nothing pending
          ...r.terms.flatMap((t) => [t.total, t.paid, t.due ? Math.max(t.total - t.paid, 0) : 0]),
          r.pending,
        ]),
      };
}

/** F1's Export (plan M11 decision 11; ADR-041): the filtered list, one line per pupil, recorded in export_log. */
export async function exportPending(
  user: AuthUser,
  f: CollectionFilters,
  today: string,
  format: ExportFormat = "csv",
): Promise<Buffer> {
  const list = await pendingExport(user, f, today, format);
  const file = await renderList(format, list);
  await withActor(user.id, "export", (tx) =>
    tx
      .insert(exportLog)
      .values({ actorUserId: user.id, what: "fee_pending_csv", filters: { ...f, format }, rowCount: list.rows.length }),
  );
  return file;
}

// a refund's figures are negative: the sign goes in front, formatFils works on whole positive fils
const signed = (fils: number) => `${fils < 0 ? "-" : ""}${formatFils(Math.abs(fils))}`;

/** The Payments log's Export (F6, plan M12 decision 15; ADR-041): every column plus the amount before VAT and the VAT (refunds and cancellations are rows too, M14), recorded in export_log. */
export async function exportPayments(
  user: AuthUser,
  f: PaymentsFilters,
  format: ExportFormat = "csv",
): Promise<Buffer> {
  const { rows, takers } = await paymentsLog(user, f);
  // Excel adds up a number, not text; the CSV keeps two decimals without thousands commas, paper has them
  const fils = (n: number | null) =>
    n === null ? "" : format === "xlsx" ? n / 100 : format === "pdf" ? signed(n) : signed(n).replaceAll(",", "");
  const narrowed =
    f.institutionId && (await visibleInstitutions(user, "payment.log")).find((i) => i.id === f.institutionId)?.name;
  const file = await renderList(format, {
    title: "Payments",
    filters: [
      f.institutionId && (narrowed ?? "One institution"),
      f.from === f.to ? formatDate(f.from) : `${formatDate(f.from)} to ${formatDate(f.to)}`,
      f.mode && MODE_LABEL[f.mode],
      f.takenBy && `Taken by ${takers.find((t) => t.id === f.takenBy)?.name ?? "one person"}`,
    ].filter((x): x is string => !!x),
    columns: [
      "Date",
      "Receipt no.",
      "Student",
      "Admission number",
      "Grade · Division",
      "For",
      "Mode",
      "Reference",
      "Amount",
      "Amount before VAT",
      "VAT",
      "Taken by",
      "Note",
    ],
    rows: rows.map((r) => [
      r.date,
      r.no,
      r.studentName,
      r.admissionNo,
      r.grade,
      r.terms.length ? termsLabel(r.terms) : "",
      MODE_LABEL[r.mode],
      r.reference,
      // a cancelled receipt and its cancellation count nowhere, so they carry no amount; a refund is negative
      r.amount,
      // an imported payment has no VAT split
      fils(r.beforeVatFils),
      fils(r.vatFils),
      r.takenBy,
      r.note ?? "",
    ]),
  });
  await withActor(user.id, "export", (tx) =>
    tx
      .insert(exportLog)
      .values({ actorUserId: user.id, what: "payments_csv", filters: { ...f, format }, rowCount: rows.length }),
  );
  return file;
}
