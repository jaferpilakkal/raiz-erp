import { z } from "zod";

/**
 * An admission number as the office types it: legacy formats are kept (stored as text), but upper-cased and trimmed,
 * so "rz-2027-005 " and "RZ-2027-005" are one number to the unique indexes (ADR-015).
 */
export const admissionNo = z
  .string({ error: "Enter the admission number" })
  .trim()
  .toUpperCase()
  .min(1, "Enter the admission number")
  .regex(/^[A-Z0-9][A-Z0-9/-]{0,39}$/, "Use letters, digits, - or / only, like RZ-2027-001");

const person = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * A re-registration keeps the child's own number, so the student holding it should be this child: same name (case
 * and spacing aside) and date of birth. A mismatch only warns (requirements §4.4: everything but a duplicate warns).
 */
export const sameChild = (a: { fullName: string; dob: string }, b: { fullName: string; dob: string }) =>
  person(a.fullName) === person(b.fullName) && a.dob === b.dob;

/** "Next free" for a year (requirements §5): the highest RZ-<year>-<n> already used, plus one, at least three digits. */
export function nextAdmissionNo(startYear: number, taken: readonly string[]): string {
  const re = new RegExp(`^RZ-${startYear}-(\\d+)$`);
  const max = Math.max(0, ...taken.map((t) => Number(re.exec(t)?.[1] ?? 0)));
  return `RZ-${startYear}-${String(max + 1).padStart(3, "0")}`;
}
