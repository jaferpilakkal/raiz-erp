import type { AuthUser } from "@/lib/authz";
import { listApplications, type Filters } from "@/lib/db/applications";
import { toCsv } from "./csv";
import { siblingLabel, transportLabel } from "./labels";

const HEADER = [
  "Reference",
  "Submitted",
  "Adm. no.",
  "Student",
  "Institution",
  "Type",
  "Grade",
  "Sibling",
  "Transport",
  "Status",
  "Flags",
];

/** The same rows, scope and filters as the list on screen; sensitive columns (Emirates ID, phones, medical) are not exported. */
export async function applicationsCsv(user: AuthUser, f: Filters): Promise<string> {
  const rows = await listApplications(user, f);
  return toCsv([
    HEADER,
    ...rows.map((r) => [
      r.reference,
      r.submittedAt.toISOString().slice(0, 10),
      r.admissionNo ?? r.claimedAdmissionNo,
      r.studentName,
      r.institutionName,
      r.admissionType === "new" ? "New" : "Re-registration",
      r.gradeName,
      siblingLabel(r),
      transportLabel(r),
      r.status,
      r.flags.join("; "),
    ]),
  ]);
}
