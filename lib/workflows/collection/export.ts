import { toCsv } from "@/lib/applications/csv";
import type { AuthUser } from "@/lib/authz";
import { collectionList, type CollectionFilters } from "@/lib/db/collection";
import { MODE_LABEL, paymentsLog, termsLabel, type PaymentsFilters } from "@/lib/db/payments";
import { exportLog } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { formatFils } from "@/lib/format";

/** The Pending CSV (F1 "Export", plan M11 decision 11): the filtered list, one line per pupil, recorded in export_log. */
export async function exportPending(user: AuthUser, f: CollectionFilters, today: string): Promise<string> {
  const { rows } = await collectionList(user, f, today);
  const csv = toCsv([
    [
      "Student",
      "Admission number",
      "Institution",
      "Grade · Division",
      "Father's phone",
      "Mother's phone",
      ...[1, 2, 3].flatMap((n) => [`Term ${n} total`, `Term ${n} paid`, `Term ${n} pending`]),
      "Pending",
    ],
    ...rows.map((r) => [
      r.studentName,
      r.admissionNo,
      r.institutionName,
      r.divisionName ? `${r.gradeName} · ${r.divisionName}` : r.gradeName,
      r.fatherPhone,
      r.motherPhone,
      // a term not yet due has nothing pending
      ...r.terms.flatMap((t) => [t.total, t.paid, t.due ? Math.max(t.total - t.paid, 0) : 0]),
      r.pending,
    ]),
  ]);
  await withActor(user.id, "export", (tx) =>
    tx.insert(exportLog).values({ actorUserId: user.id, what: "fee_pending_csv", filters: f, rowCount: rows.length }),
  );
  return csv;
}

// a spreadsheet figure: formatFils without its thousands commas
// (a refund's figures are negative: the sign goes in front, formatFils works on whole positive fils)
const plain = (fils: number) => `${fils < 0 ? "-" : ""}${formatFils(Math.abs(fils)).replaceAll(",", "")}`;

/** The Payments log CSV (F6 "Export CSV", plan M12 decision 15): every column plus the amount before VAT and the VAT (refunds and cancellations are rows too, M14), recorded in export_log. */
export async function exportPayments(user: AuthUser, f: PaymentsFilters): Promise<string> {
  const { rows } = await paymentsLog(user, f);
  const csv = toCsv([
    [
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
    ...rows.map((r) => [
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
      r.beforeVatFils === null ? "" : plain(r.beforeVatFils),
      r.vatFils === null ? "" : plain(r.vatFils),
      r.takenBy,
      r.note ?? "",
    ]),
  ]);
  await withActor(user.id, "export", (tx) =>
    tx.insert(exportLog).values({ actorUserId: user.id, what: "payments_csv", filters: f, rowCount: rows.length }),
  );
  return csv;
}
