import { describe, expect, it } from "vitest";
import { feeText } from "../fee-text";

describe("feeText", () => {
  it("prints whole dirhams and AED, no fils", () => expect(feeText(9655)).toBe("9655 AED"));
  it("refuses an amount that is not a whole number of dirhams", () =>
    expect(() => feeText(9655.5)).toThrow(RangeError));
});
