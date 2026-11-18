import type { AuthUser } from "@/lib/authz";
import { listApplications, type Filters } from "@/lib/db/applications";
import { studentsList, type StudentFilters } from "@/lib/db/students";
import { env } from "@/lib/env";
import { toCsv } from "./csv";
import { FLAG_LABEL } from "./flags";
import { siblingLabel, STATUS_LABEL, STUDENT_STATUS_LABEL, transportLabel } from "./labels";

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

/** Screen 12's Export: the list's rows and columns, without its cap. */
export async function studentsCsv(user: AuthUser, f: StudentFilters): Promise<{ csv: string; count: number }> {
  const rows = await studentsList(user, f, { limit: null });
  const csv = toCsv([
    ["Adm. no.", "Student", "Institution", "Grade · division", "Type", "Fee", "Enrolment", "Student status"],
    ...rows.map((r) => [
      r.admissionNo,
      r.studentName,
      r.institutionName,
      `${r.gradeName} · ${r.divisionName ?? "none"}`,
      r.admissionType === "new" ? "New" : r.admissionType === "re_registration" ? "Re-registration" : null,
      r.fee,
      STATUS_LABEL[r.enrolmentStatus],
      STUDENT_STATUS_LABEL[r.studentStatus],
    ]),
  ]);
  return { csv, count: rows.length };
}
