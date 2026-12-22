import { describe, expect, it } from "vitest";
import { printFit } from "@/lib/transport/print-fit";

// Stage 3 task 5.2 (R9). That a full bus really prints on one sheet is checked in transport.spec.
describe("printFit", () => {
  it("leaves a short list as it is, makes a longer one smaller, and stops where it could not be read", () => {
    expect(printFit([])).toBe(1);
    expect(printFit(Array(22).fill(15))).toBe(1);
    expect(printFit(Array(50).fill(15))).toBeLessThan(1);
    expect(printFit(Array(50).fill(40))).toBeLessThan(printFit(Array(50).fill(15)));
    expect(printFit(Array(100).fill(300))).toBe(0.6);
  });
});
