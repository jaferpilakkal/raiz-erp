import type { AuthUser } from "@/lib/authz";
import { listApplications, type Filters } from "@/lib/db/applications";
import { env } from "@/lib/env";
import { toCsv } from "./csv";
import { FLAG_LABEL } from "./flags";
import { siblingLabel, STATUS_LABEL, transportLabel } from "./labels";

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

/**
 * The same scope and filters as the list on screen, without its row cap; sensitive columns (Emirates ID, phones,
 * medical) are not exported. Dates are calendar dates in Asia/Dubai.
 */
export async function applicationsCsv(user: AuthUser, f: Filters): Promise<{ csv: string; count: number }> {
  const rows = await listApplications(user, f, { limit: null });
  const csv = toCsv([
    HEADER,
    ...rows.map((r) => [
      r.reference,
      r.submittedAt.toLocaleDateString("en-CA", { timeZone: env().APP_TIMEZONE }),
      r.admissionNo ?? r.claimedAdmissionNo,
      r.studentName,
      r.institutionName,
      r.admissionType === "new" ? "New" : "Re-registration",
      r.gradeName,
      siblingLabel(r),
      transportLabel(r),
      STATUS_LABEL[r.listStatus],
      r.flags.map((x) => FLAG_LABEL[x]).join("; "),
    ]),
  ]);
  return { csv, count: rows.length };
}
