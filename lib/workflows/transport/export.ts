// Students as a file or on paper (R2): what the filters show, for whoever keeps transport there; each is recorded.
import { eq } from "drizzle-orm";
import { authorize, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { exportLog, institution } from "@/lib/db/schema";
import { transportStudents } from "@/lib/db/transport/students";
import { withActor } from "@/lib/db/with-actor";
import { renderList, type ExportFormat } from "@/lib/export";
import { formatClass, formatGrade } from "@/lib/format";
import { filtered, known, type TransportFilter } from "@/lib/transport/filter";

const COLUMNS = ["Admission no", "Student", "Class", "Area", "Pick-up and drop point", "Bus", "Trip", "Route"];

/** The list, and its row in `export_log`; null for an institution where the user keeps no transport. */
async function taken(user: AuthUser, institutionId: string, f: TransportFilter, format: ExportFormat | "print") {
  if (!authorize(user, "transport.manage", { institutionId }).ok) return null;
  const day = today();
  const [all, [at]] = await Promise.all([
    transportStudents(institutionId, day),
    db().select({ name: institution.name }).from(institution).where(eq(institution.id, institutionId)),
  ]);
  const chosen = known(all, f);
  const shown = filtered(all, chosen);
  const rows = shown.map((r) => [
    r.admissionNo,
    r.name,
    r.divisionName ? formatClass(r.gradeName, r.divisionName) : formatGrade(r.gradeName),
    r.areaName ?? "",
    r.pickupPoint ?? "",
    r.place?.busNumber ?? "",
    r.place?.trip ?? "",
    r.place?.routeName ?? r.unbilled ?? "Not assigned",
  ]);
  // each filter's value as the screen names it, from any child who has it
  const one = all.find((r) => chosen.gradeId === r.gradeId);
  const inClass = all.find((r) => chosen.divisionId === r.divisionId);
  const names = [
    at!.name,
    chosen.gradeId && formatGrade(one!.gradeName),
    chosen.divisionId && formatClass(inClass!.gradeName, inClass!.divisionName!),
    chosen.areaId && all.find((r) => r.areaId === chosen.areaId)!.areaName,
    chosen.busId && all.find((r) => r.place?.busId === chosen.busId)!.place!.busNumber,
    chosen.routeId && all.find((r) => r.place?.routeId === chosen.routeId)!.place!.routeName,
    chosen.unassigned && "Not assigned",
  ].filter((n): n is string => !!n);
  await withActor(user.id, "export", (tx) =>
    tx.insert(exportLog).values({
      actorUserId: user.id,
      what: "transport_students",
      filters: { institutionId, ...chosen, format, day },
      rowCount: rows.length,
    }),
  );
  return { title: "Transport students", filters: names, columns: COLUMNS, rows, day };
}

export async function exportTransportStudents(
  user: AuthUser,
  institutionId: string,
  f: TransportFilter,
  format: ExportFormat,
): Promise<Buffer | null> {
  const list = await taken(user, institutionId, f, format);
  return list && renderList(format, list);
}

export const printTransportStudents = (user: AuthUser, institutionId: string, f: TransportFilter) =>
  taken(user, institutionId, f, "print");
