import { describe, expect, it } from "vitest";
import { dirhamsInWords, formatFils } from "../format";

describe("dirhamsInWords", () => {
  it.each([
    [1292, "One thousand two hundred ninety-two dirhams only"],
    [1, "One dirham only"],
    [100, "One hundred dirhams only"],
    [1000, "One thousand dirhams only"],
    [10000, "Ten thousand dirhams only"],
    [100000, "One hundred thousand dirhams only"],
    [1000000, "One million dirhams only"],
    [19, "Nineteen dirhams only"],
    [40, "Forty dirhams only"],
    [9999999, "Nine million nine hundred ninety-nine thousand nine hundred ninety-nine dirhams only"],
  ])("%i", (n, words) => expect(dirhamsInWords(n)).toBe(words));

  it.each([0, -1, 1.5, 10_000_000])("refuses %s", (n) => expect(() => dirhamsInWords(n)).toThrow());
});

describe("formatFils", () => {
  it.each([
    [154476, "1,544.76"],
    [5, "0.05"],
    [100, "1.00"],
    [0, "0.00"],
  ])("%i", (f, s) => expect(formatFils(f)).toBe(s));
});
