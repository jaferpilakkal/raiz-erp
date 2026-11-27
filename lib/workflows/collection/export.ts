import { toCsv } from "@/lib/applications/csv";
import type { AuthUser } from "@/lib/authz";
import { collectionList, type CollectionFilters } from "@/lib/db/collection";
import { exportLog } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";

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
