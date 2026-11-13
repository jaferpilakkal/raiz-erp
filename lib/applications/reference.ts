import { randomInt } from "node:crypto";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L

/** Random, not sequential, so a reference reveals nothing about how many forms exist: "A7K2-9QXM". */
export function newReference(): string {
  const pick = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `${pick()}-${pick()}`;
}

/** True only for something newReference() could have produced (query strings are shown back on screen). */
export const isReference = (s: unknown): s is string =>
  typeof s === "string" && /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/.test(s);
