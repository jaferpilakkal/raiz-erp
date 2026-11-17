import type { Aed } from "@/lib/fees";

/** Whole dirhams as text: 9655 → "9655 AED". Refuses fils rather than printing them. */
export function feeText(aed: Aed): string {
  if (!Number.isInteger(aed)) throw new RangeError(`not whole dirhams: ${aed}`);
  return `${aed} AED`;
}
