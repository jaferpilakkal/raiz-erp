import { formatDate } from "@/lib/format";

export type CheckInput = {
  emiratesIdValidTo: string | null; // YYYY-MM-DD
  yearEnd: string; // last day of the form's academic year
  duplicate: boolean; // same name + date of birth on another form this year (computed in SQL)
  photoPath: string | null;
  siblingClaimed: boolean;
  siblingVerdict: "verified" | "not_eligible" | null;
};
export type Check = {
  key: "emirates_id" | "duplicate" | "photo" | "sibling";
  label: string;
  ok: boolean;
  value: string;
};

/**
 * Screen 5's checks panel (requirements §4.4), computed on read. They warn and never block: the only hard stop is a
 * duplicate admission number, which the confirm workflow enforces.
 */
export function computeChecks(a: CheckInput): Check[] {
  const id = a.emiratesIdValidTo;
  return [
    {
      key: "emirates_id",
      label: "Emirates ID valid past AY end",
      ok: id !== null && id > a.yearEnd,
      value: id === null ? "Not given" : id > a.yearEnd ? "Pass" : `Expires ${formatDate(id)}`,
    },
    {
      key: "duplicate",
      label: "Duplicate (name + DOB)",
      ok: !a.duplicate,
      value: a.duplicate ? "Possible duplicate" : "None",
    },
    { key: "photo", label: "Photo uploaded", ok: a.photoPath !== null, value: a.photoPath ? "Yes" : "No" },
    {
      key: "sibling",
      label: "Sibling claim",
      ok: !a.siblingClaimed || a.siblingVerdict !== null,
      value:
        a.siblingVerdict === "verified"
          ? "Verified"
          : a.siblingVerdict === "not_eligible"
            ? "Not eligible"
            : a.siblingClaimed
              ? "To verify"
              : "No claim",
    },
  ];
}
