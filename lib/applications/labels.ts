type SiblingBits = { siblingClaimed: boolean; siblingVerdict: "verified" | "not_eligible" | null };
type TransportBits = { transportOptIn: boolean; areaName: string; transportMonthly: number | null };

export const siblingLabel = (r: SiblingBits) =>
  r.siblingVerdict === "verified"
    ? "Verified"
    : r.siblingVerdict === "not_eligible"
      ? "Not eligible"
      : r.siblingClaimed
        ? "Claimed"
        : "—";

/** "Baniyas · 330" (whole AED per month), or "—" when the family did not opt in. */
export const transportLabel = (r: TransportBits) =>
  r.transportOptIn ? (r.transportMonthly === null ? r.areaName : `${r.areaName} · ${r.transportMonthly}`) : "—";

export const STUDENT_STATUS_LABEL = { active: "Active", withdrawn: "Withdrawn", alumni: "Alumni" } as const;

export const STATUS_LABEL = {
  submitted: "Submitted",
  needs_info: "Needs info",
  approved: "Approved",
  rejected: "Rejected",
  // a form's list status once its enrolment moves on (lib/db/applications.ts)
  enrolled: "Enrolled",
  completed: "Completed",
  withdrawn: "Withdrawn",
} as const;
