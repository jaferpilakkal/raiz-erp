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

const TOKENS = /\{(YYYY|YY|T|N+)\}/g;
const render = (format: string, startYear: number, n: number, term = 1) =>
  format.replace(TOKENS, (_, t: string) =>
    t === "YYYY"
      ? String(startYear)
      : t === "YY"
        ? String(startYear % 100).padStart(2, "0")
        : t === "T"
          ? String(term)
          : String(n).padStart(t.length, "0"),
  );
const count = (f: string, re: RegExp) => (f.match(re) ?? []).length;

/**
 * A number format (ADR-019, ADR-027): letters, digits, - and /, at most one year token ({YYYY} or {YY}, the academic
 * year's start year) and exactly one counter, {N}…{NNNNNN}, whose length is the minimum digits. `term` allows {T}
 * (the term of the date, once at most); `year` requires the year token. Every number it can make, up to 999999 in
 * 2099, Term 3, must still be a valid admission number (the 40-character rule).
 */
const numberFormat = (what: string, { term, year }: { term: boolean; year: boolean }) =>
  z
    .string({ error: `Enter the ${what} format` })
    .trim()
    .toUpperCase()
    .refine(
      (f) => (term ? /^(?:[A-Z0-9/-]|\{(?:YYYY|YY|T|N{1,6})\})+$/ : /^(?:[A-Z0-9/-]|\{(?:YYYY|YY|N{1,6})\})+$/).test(f),
      {
        error: `Use letters, digits, - or /, and the tokens {YYYY}, {YY}${term ? ", {T}" : ""} and {N}…{NNNNNN}`,
      },
    )
    .refine((f) => count(f, /\{N+\}/g) === 1, { error: "Put exactly one counter, like {NNN}, in the format" })
    .refine((f) => count(f, /\{YY(?:YY)?\}/g) <= 1, { error: "Use the year at most once" })
    .refine((f) => !year || count(f, /\{YY(?:YY)?\}/g) === 1, { error: "Put the year, {YYYY} or {YY}, in the format" })
    .refine((f) => count(f, /\{T\}/g) <= 1, { error: "Use the term {T} at most once" })
    .refine((f) => admissionNo.safeParse(render(f, 2099, 999999, 3)).success, {
      error: "The format makes numbers that are too long or do not start with a letter or digit",
    });

/** An institution's admission-number format (screen 10, ADR-019): no {T}, the year optional. */
export const admissionNoFormat = numberFormat("admission number", { term: false, year: false });
/** Receipt numbers (F7): the year required, {T} allowed once. */
export const receiptNoFormat = numberFormat("receipt number", { term: true, year: true });
/** Credit-note numbers (F7): the year required; no {T}, since nothing defines a credit note's term (decision 3). */
export const creditNoteFormat = numberFormat("credit note number", { term: false, year: true });

/** One numbering, the counter width and letter case aside: "RLC-{YYYY}-{NNN}" and "rlc-{YYYY}-{NNNN}" (decision 4). */
export const sameFormat = (a: string, b: string) => {
  const norm = (f: string) =>
    f
      .trim()
      .toUpperCase()
      .replace(/\{N+\}/g, "{N}");
  return norm(a) === norm(b);
};

/** Number `n` of a format in a year and term; null when it would break the 40-character rule. */
export function renderNumber(format: string, startYear: number, term: number, n: number): string | null {
  const s = render(format, startYear, n, term);
  return admissionNo.safeParse(s).success ? s : null;
}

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
