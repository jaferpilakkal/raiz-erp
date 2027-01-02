import type { AuthUser } from "@/lib/authz";
import { listApplications, type Filters } from "@/lib/db/applications";
import { yearTotals } from "@/lib/db/fee-plan";
import { feesListed, studentsList, type StudentFilters } from "@/lib/db/students";
import { yearNames } from "@/lib/db/years";
import { env } from "@/lib/env";
import type { ListExport } from "@/lib/export";
import { formatAdmissionType, formatClass, formatYear, formatYears } from "@/lib/format";
import { FLAG_LABEL } from "./flags";
import { SIBLING_FILTER_LABEL, siblingLabel, STATUS_LABEL, STUDENT_STATUS_LABEL, transportLabel } from "./labels";
import { changedWords } from "./rereg";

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
 * what the list was narrowed to (a PDF prints it); a filter's name comes from the rows it kept. A year's
 * re-registrations also say what the parent changed and the year's fees (Y6).
 */
export async function applicationsExport(user: AuthUser, f: Filters): Promise<ListExport> {
  const rows = await listApplications(user, f, { limit: null });
  const totals = f.year && f.type === "re_registration" ? await yearTotals(rows) : null;
  return {
    title: "Submissions",
    filters: words([
      f.year && formatYear(f.year, { ay: true }),
      f.status && STATUS_LABEL[f.status as keyof typeof STATUS_LABEL],
      f.institutionId && (rows[0]?.institutionName ?? "One institution"),
      f.type && formatAdmissionType(f.type),
      f.sibling && f.sibling !== "any" && `Sibling: ${SIBLING_FILTER_LABEL[f.sibling]}`,
      f.q && `Search: ${f.q}`,
    ]),
    columns: totals ? [...HEADER, "Changed", "Fees, year"] : HEADER,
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
      ...(totals ? [r.changed && changedWords(r.changed), totals.get(r.id) ?? null] : []),
    ]),
  };
}

/** Screen 12's Export: the list's rows and columns, without its cap; no Fee column for who reads no fees there. */
export async function studentsExport(user: AuthUser, f: StudentFilters): Promise<ListExport> {
  const [rows, years] = await Promise.all([studentsList(user, f, { limit: null }), yearNames(f.yearIds)]);
  const fees = feesListed(user, f.institutionId);
  return {
    title: "Students",
    filters: words([
      years.length > 0 && formatYears(years, { ay: true }),
      f.institutionId && (rows[0]?.institutionName ?? "One institution"),
      f.divisionId
        ? rows[0]
          ? formatClass(rows[0].gradeName, rows[0].divisionName)
          : "One division"
        : f.gradeId && (rows[0] ? formatClass(rows[0].gradeName) : "One grade"),
      f.status && STATUS_LABEL[f.status as keyof typeof STATUS_LABEL],
      f.q && `Search: ${f.q}`,
    ]),
    columns: [
      "Adm. no.",
      "Student",
      "Institution",
      "Grade · division",
      "Type",
      ...(fees ? ["Fee"] : []),
      "Enrolment",
      "Student status",
    ],
    rows: rows.map((r) => [
      r.admissionNo,
      r.studentName,
      r.institutionName,
      `${r.gradeName} · ${r.divisionName ?? "none"}`,
      r.admissionType === "new" ? "New" : r.admissionType === "re_registration" ? "Re-registration" : null,
      ...(fees ? [r.fee ?? null] : []),
      STATUS_LABEL[r.enrolmentStatus],
      STUDENT_STATUS_LABEL[r.studentStatus],
    ]),
  };
}
