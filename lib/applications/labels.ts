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

/** Screen 4's sibling filter in words (the picker and an export's filters line). */
export const SIBLING_FILTER_LABEL = {
  claimed: "Claimed, to verify",
  verified: "Verified",
  not_eligible: "Not eligible",
  none: "No sibling",
} as const;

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

const DOCUMENT_NAME: Record<string, string> = {
  admission_letter: "Letter",
  id_card: "ID card",
  ot_card: "OT card",
  receipt: "Receipt",
  credit_note: "Credit note",
  refund_letter: "Refund letter",
  leaving_certificate: "Leaving certificate",
};

/** A document's Activity log title: the letter, the cards and the leaving certificate have versions; a money document never does (ADR-026). */
export function documentTitle(kind: unknown, version: unknown): string {
  const name = DOCUMENT_NAME[String(kind)] ?? "Document";
  return ["admission_letter", "id_card", "ot_card", "leaving_certificate"].includes(String(kind))
    ? `${name} v${version} generated`
    : `${name} generated`;
}
