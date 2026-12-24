export type Flag = "sibling_to_verify" | "emirates_id_expired" | "photo_missing" | "duplicate" | "grade_moved";

export const FLAG_LABEL: Record<Flag, string> = {
  sibling_to_verify: "Sibling to verify",
  emirates_id_expired: "Emirates ID expired",
  photo_missing: "Photo missing",
  duplicate: "Possible duplicate",
  grade_moved: "Grade to check",
};

export type FlagInput = {
  siblingClaimed: boolean;
  siblingVerdict: "verified" | "not_eligible" | null;
  emiratesIdValidTo: string | null; // YYYY-MM-DD
  photoPath: string | null;
  duplicate: boolean; // same name + date of birth on another form this year (computed in SQL)
  /** What the record says of a child whose parent has answered for next year (`answerChecks`). */
  recordPhoto: string | null;
  siblingWaits: boolean;
  gradeMoved: boolean;
};

/** Flags are computed on every read, never stored, so they cannot go stale. `today` is a YYYY-MM-DD calendar date. */
export function computeFlags(a: FlagInput, today: string): Flag[] {
  const flags: Flag[] = [];
  if (a.siblingClaimed && a.siblingVerdict === null && !a.siblingWaits) flags.push("sibling_to_verify");
  if (a.emiratesIdValidTo !== null && a.emiratesIdValidTo < today) flags.push("emirates_id_expired");
  if (!(a.photoPath ?? a.recordPhoto)) flags.push("photo_missing");
  if (a.duplicate) flags.push("duplicate");
  if (a.gradeMoved) flags.push("grade_moved");
  return flags;
}
