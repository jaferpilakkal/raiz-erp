import type { contractType, hrListKind, leavingReason, staffFileKind, staffGender } from "@/lib/db/schema";

/** A person's own documents, in the drawing's order (H4). */
export type StaffFileKind = (typeof staffFileKind.enumValues)[number];
export const FILE_LABEL: Record<StaffFileKind, string> = {
  emirates_id: "Emirates ID",
  passport: "Passport",
  visa: "Visa",
  work_permit: "Work permit",
  spouse_emirates_id: "Spouse's Emirates ID",
};
export const FILE_KINDS = Object.keys(FILE_LABEL) as StaffFileKind[];

export const GENDER: Record<(typeof staffGender.enumValues)[number], string> = { female: "Female", male: "Male" };
export const CONTRACT_TYPE: Record<(typeof contractType.enumValues)[number], string> = {
  full_time: "Full time",
  part_time: "Part time",
  temporary: "Temporary",
};
export const LEAVING_REASON: Record<(typeof leavingReason.enumValues)[number], string> = {
  resigned: "Resigned",
  contract_ended: "Contract ended",
  terminated: "Terminated",
};
/** HR's short lists (H13), in the drawing's order. */
export const LIST_LABEL: Record<(typeof hrListKind.enumValues)[number], string> = {
  job_title: "Job titles",
  department: "Departments",
  allowance: "Allowances",
  appraisal_teacher: "Appraisal points, teachers",
  appraisal_other: "Appraisal points, other staff",
};
