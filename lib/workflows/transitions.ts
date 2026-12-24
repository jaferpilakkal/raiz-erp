import type { applicationStatus, enrolmentStatus, studentStatus } from "@/lib/db/schema";

export type ApplicationStatus = (typeof applicationStatus.enumValues)[number];
export type EnrolmentStatus = (typeof enrolmentStatus.enumValues)[number];
export type StudentStatus = (typeof studentStatus.enumValues)[number];

/**
 * The state machines of docs/data-model.md §4. `approved` (application) and `enrolled` (enrolment) are reached only
 * through approveApplication and allocateDivision; a generic status change must never offer them.
 */
export const APPLICATION_MOVES: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  submitted: ["needs_info", "approved", "rejected"],
  needs_info: ["submitted", "approved", "rejected"], // back to submitted: the office received the info (requirements §5)
  approved: [],
  rejected: [],
};
export const ENROLMENT_MOVES: Record<EnrolmentStatus, readonly EnrolmentStatus[]> = {
  // completed without a class: only by the night the year ends (stage 5, gap 16)
  approved: ["enrolled", "completed", "withdrawn"],
  // back to approved only from a grade correction (correctApplication, ADR-023): its division belongs to the old grade
  enrolled: ["approved", "completed", "withdrawn"],
  completed: [],
  withdrawn: ["approved"], // the child comes back in the same year, on the same fees (C3); a division is given again
};
export const STUDENT_MOVES: Record<StudentStatus, readonly StudentStatus[]> = {
  active: ["withdrawn", "alumni"],
  withdrawn: ["active"],
  alumni: ["active"], // comes back, by re-registration (DR-63)
};

/** Forms still being reviewed: the lock switch saves and the review actions apply only to these. */
export const OPEN_STATUSES: readonly ApplicationStatus[] = ["submitted", "needs_info"];

export const canMove = <S extends string>(moves: Record<S, readonly S[]>, from: S, to: S) => moves[from].includes(to);

/** The states from which `to` may be reached: the `WHERE status IN (…)` of a status update. */
export const fromsOf = <S extends string>(moves: Record<S, readonly S[]>, to: S) =>
  (Object.keys(moves) as S[]).filter((from) => moves[from].includes(to));

/**
 * Change status (screen 12): the enrolment moves a person makes. `enrolled` comes only from allocation; `approved` is
 * chosen only for a child who left and comes back, else it comes from approval or a grade correction (data-model §4);
 * Alumni comes with the year's end (Y9), which also completes a place without a class.
 */
export const statusChoices = (from: EnrolmentStatus) =>
  ENROLMENT_MOVES[from].filter(
    (to) =>
      to !== "enrolled" && (to !== "approved" || from === "withdrawn") && (to !== "completed" || from === "enrolled"),
  );
/** The states a person may move to `to` from: the `WHERE status IN (…)` of Change status. */
export const choosableFrom = (to: EnrolmentStatus) =>
  (Object.keys(ENROLMENT_MOVES) as EnrolmentStatus[]).filter((from) => statusChoices(from).includes(to));
