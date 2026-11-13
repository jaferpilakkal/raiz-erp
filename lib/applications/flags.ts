export type Flag = "sibling_to_verify" | "emirates_id_expired" | "photo_missing" | "duplicate";

export const FLAG_LABEL: Record<Flag, string> = {
  sibling_to_verify: "Sibling to verify",
  emirates_id_expired: "Emirates ID expired",
  photo_missing: "Photo missing",
  duplicate: "Possible duplicate",
};

export type FlagInput = {
  siblingClaimed: boolean;
  siblingVerdict: "verified" | "not_eligible" | null;
  emiratesIdValidTo: string | null; // YYYY-MM-DD
  photoPath: string | null;
  duplicate: boolean; // same name + date of birth on another form this year (computed in SQL)
};

/** Flags are computed on every read, never stored, so they cannot go stale. `today` is a YYYY-MM-DD calendar date. */
export function computeFlags(a: FlagInput, today: string): Flag[] {
  const flags: Flag[] = [];
  if (a.siblingClaimed && a.siblingVerdict === null) flags.push("sibling_to_verify");
  if (a.emiratesIdValidTo !== null && a.emiratesIdValidTo < today) flags.push("emirates_id_expired");
  if (!a.photoPath) flags.push("photo_missing");
  if (a.duplicate) flags.push("duplicate");
  return flags;
}
