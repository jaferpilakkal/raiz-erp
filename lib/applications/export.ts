import type { AuthUser } from "@/lib/authz";
import { listApplications, type Filters } from "@/lib/db/applications";
import { academicYears, studentsList, type StudentFilters } from "@/lib/db/students";
import { env } from "@/lib/env";
import type { ListExport } from "@/lib/export";
import { formatAdmissionType, formatClass, formatYear } from "@/lib/format";
import { FLAG_LABEL } from "./flags";
import { SIBLING_FILTER_LABEL, siblingLabel, STATUS_LABEL, STUDENT_STATUS_LABEL, transportLabel } from "./labels";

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
const words = (xs: (string | false | null | undefined)[]) => xs.filter((x): x is string => !!x);

/**
 * Screen 4's Export: the same scope and filters as the list on screen, without its row cap; sensitive columns
 * (Emirates ID, phones, medical) are not exported. Dates are calendar dates in Asia/Dubai. `filters` says in words
 * what the list was narrowed to (a PDF prints it); a filter's name comes from the rows it kept.
 */
export async function applicationsExport(user: AuthUser, f: Filters): Promise<ListExport> {
  const rows = await listApplications(user, f, { limit: null });
  return {
    title: "Submissions",
    filters: words([
      f.status && STATUS_LABEL[f.status as keyof typeof STATUS_LABEL],
      f.institutionId && (rows[0]?.institutionName ?? "One institution"),
      f.type && formatAdmissionType(f.type),
      f.sibling && f.sibling !== "any" && `Sibling: ${SIBLING_FILTER_LABEL[f.sibling]}`,
      f.q && `Search: ${f.q}`,
    ]),
    columns: HEADER,
    rows: rows.map((r) => [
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
  };
}

/** Screen 12's Export: the list's rows and columns, without its cap. */
export async function studentsExport(user: AuthUser, f: StudentFilters): Promise<ListExport> {
  const [rows, years] = await Promise.all([studentsList(user, f, { limit: null }), academicYears()]);
  const year = years.find((y) => y.id === f.yearId)?.label;
  return {
    title: "Students",
    filters: words([
      year && formatYear(year, { ay: true }),
      f.institutionId && (rows[0]?.institutionName ?? "One institution"),
      f.divisionId
        ? rows[0]
          ? formatClass(rows[0].gradeName, rows[0].divisionName)
          : "One division"
        : f.gradeId && (rows[0] ? formatClass(rows[0].gradeName) : "One grade"),
      f.status && STATUS_LABEL[f.status as keyof typeof STATUS_LABEL],
      f.q && `Search: ${f.q}`,
    ]),
    columns: ["Adm. no.", "Student", "Institution", "Grade · division", "Type", "Fee", "Enrolment", "Student status"],
    rows: rows.map((r) => [
      r.admissionNo,
      r.studentName,
      r.institutionName,
      `${r.gradeName} · ${r.divisionName ?? "none"}`,
      r.admissionType === "new" ? "New" : r.admissionType === "re_registration" ? "Re-registration" : null,
      r.fee,
      STATUS_LABEL[r.enrolmentStatus],
      STUDENT_STATUS_LABEL[r.studentStatus],
    ]),
  };
}
