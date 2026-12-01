import { describe, expect, it } from "vitest";
import { fit, lineCount } from "../pdf/brand";

// The letter's right-hand value column is 153.6 pt; the cards' name block about 146 pt.
describe("fit: a word wider than its box is set smaller, never broken", () => {
  it("keeps the size when the longest word fits", () => {
    expect(fit("khalid.r@example.com", 153.6, 8.5)).toBe(8.5);
    expect(fit("VILLA 14, STREET 9, BANIYAS WEST", 153.6, 8.5)).toBe(8.5); // breaks at its spaces
  });

  it("shrinks a long email to fit, in quarter points", () => {
    const size = fit("mohammed.abdulrahman1985@example.com", 153.6, 8.5);
    expect(size).toBeLessThan(8.5);
    expect(size).toBeGreaterThanOrEqual(6.5);
    expect((size * 4) % 1).toBe(0);
  });

  it("never goes below 6.5 pt", () => {
    expect(fit("x".repeat(200), 50, 8.5)).toBe(6.5);
  });
});

describe("lineCount: breaks at spaces as react-pdf does", () => {
  it("counts the lines a card's name takes", () => {
    expect(lineCount("Aisha Rahman", 146, 11, true)).toBe(1);
    expect(lineCount("Mohammed Abdulrahman Al Example Hashimi", 146, 11, true)).toBe(3);
    expect(lineCount("Mohammed Abdulrahman Al Example Hashimi", 146, 8.5, true)).toBe(2);
  });

  it("puts a word wider than the line on a line of its own", () => {
    expect(lineCount("a mohammed.abdulrahman1985@example.com b", 50, 8.5)).toBe(3);
  });
});
