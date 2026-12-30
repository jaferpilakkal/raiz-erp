import type { Flag } from "@/lib/applications/flags";
import type { STATUS_LABEL, STUDENT_STATUS_LABEL } from "@/lib/applications/labels";
import type { TermState } from "@/lib/fees/terms";

/** The five status roles (docs/plans/ui-redesign.md 4.4). */
export type Role = "neutral" | "info" | "warning" | "success" | "danger";
export const ROLES: readonly Role[] = ["neutral", "info", "warning", "success", "danger"];

/** Plan 4.5 as data: every status, flag, term state and check value, and the role that draws it. */

/** An application's or enrolment's status, and a student's: one map, the words are the labels' own. */
export const STATUS_ROLE: Record<keyof typeof STATUS_LABEL | keyof typeof STUDENT_STATUS_LABEL, Role> = {
  submitted: "neutral", // new, nothing done yet; Approved keeps info so the two read apart (13a.3)
  needs_info: "warning",
  approved: "info",
  enrolled: "success",
  completed: "neutral",
  rejected: "danger",
  withdrawn: "neutral",
  active: "success",
  alumni: "neutral",
};

export const FLAG_ROLE: Record<Flag, Role> = {
  emirates_id_expired: "danger",
  duplicate: "danger",
  sibling_to_verify: "warning",
  place_moved: "warning",
  sibling_email: "warning",
  photo_missing: "neutral",
};

/** Flags from most to least severe: the Flags cell names the first and counts the rest. */
export const FLAG_ORDER: readonly Flag[] = [
  "emirates_id_expired",
  "duplicate",
  "place_moved",
  "sibling_to_verify",
  "sibling_email",
  "photo_missing",
];

/** Where a child's re-registration stands (Y2). */
export const REREG_ROLE = {
  "Re-registered": "success",
  "Not coming back": "neutral",
  "Not answered": "warning",
} as const;

/** A term's state. `null` is not a badge: "Not due" is muted text, "—" is the empty mark. */
export const TERM_ROLE: Record<TermState, Role | null> = {
  Paid: "success",
  "Part paid": "warning",
  Unpaid: "neutral",
  Overpaid: "info",
  "Not due": null,
  "—": null,
};

/** The sibling result in a list column. */
export const SIBLING_RESULT_ROLE = { Verified: "success", "Not eligible": "neutral", Claimed: "warning" } as const;

/** A check's value (an admission number, an Emirates ID) and the sibling search's two words. */
export const CHECK_ROLE = {
  Unique: "success",
  Valid: "success",
  Pass: "success",
  Taken: "danger",
  Expired: "danger",
  Active: "success",
  "Not active": "neutral",
} as const satisfies Record<string, Role>;
