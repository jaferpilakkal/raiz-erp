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

/** Raiz's numbers so far; every institution starts with it (ADR-019). */
export const DEFAULT_ADMISSION_NO_FORMAT = "RZ-{YYYY}-{NNN}";

const TOKENS = /\{(YYYY|YY|N+)\}/g;
const render = (format: string, startYear: number, n: number) =>
  format.replace(TOKENS, (_, t: string) =>
    t === "YYYY"
      ? String(startYear)
      : t === "YY"
        ? String(startYear % 100).padStart(2, "0")
        : String(n).padStart(t.length, "0"),
  );

/**
 * An institution's admission-number format (screen 10, ADR-019): letters, digits, - and /, at most one year token
 * ({YYYY} or {YY}, the academic year's start year) and exactly one counter, {N}…{NNNNNN}, whose length is the
 * minimum digits. Every number it can make must still be a valid admission number.
 */
export const admissionNoFormat = z
  .string({ error: "Enter the admission number format" })
  .trim()
  .toUpperCase()
  .refine((f) => /^(?:[A-Z0-9/-]|\{(?:YYYY|YY|N{1,6})\})+$/.test(f), {
    error: "Use letters, digits, - or /, and the tokens {YYYY}, {YY} and {N}…{NNNNNN}",
  })
  .refine((f) => (f.match(/\{N+\}/g) ?? []).length === 1, {
    error: "Put exactly one counter, like {NNN}, in the format",
  })
  .refine((f) => (f.match(/\{YY(?:YY)?\}/g) ?? []).length <= 1, { error: "Use the year at most once" })
  .refine((f) => admissionNo.safeParse(render(f, 2099, 999999)).success, {
    error: "The format makes numbers that are too long or do not start with a letter or digit",
  });

/** The format for one year with the counter replaced (literals are only letters, digits, - and /: nothing to escape). */
const withCounter = (format: string, startYear: number, counter: string) =>
  format.replace(TOKENS, (token, t: string) => (t.startsWith("N") ? counter : render(token, startYear, 0)));

/** The database prefilter for a year's numbers in a format: the counter becomes %. */
export const likePattern = (format: string, startYear: number) => withCounter(format, startYear, "%");

/**
 * "Next free" for an institution and year (requirements §5, ADR-019): the highest counter already used in this
 * format, plus one, never below the institution's starting number. Numbers in any other format are not counted, so
 * institutions with different formats count separately and two with the same format share one sequence. Null when the
 * format has no valid number left (its counter outgrew the 40-character limit): set a longer format on screen 10.
 */
export function nextAdmissionNo(
  format: string,
  startYear: number,
  start: number,
  taken: readonly string[],
): string | null {
  const re = new RegExp(`^${withCounter(format, startYear, "(\\d+)")}$`);
  const max = Math.max(start - 1, ...taken.map((t) => Number(re.exec(t)?.[1] ?? 0)));
  const next = render(format, startYear, max + 1);
  return admissionNo.safeParse(next).success ? next : null;
}
