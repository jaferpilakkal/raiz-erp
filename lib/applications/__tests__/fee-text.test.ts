import { describe, expect, it } from "vitest";
import { feeText } from "../fee-text";

describe("feeText", () => {
  it("prints the amount with two decimals and AED", () => expect(feeText(9655)).toBe("9655.00 AED"));
});
