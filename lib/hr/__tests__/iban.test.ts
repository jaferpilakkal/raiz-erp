import { describe, expect, it } from "vitest";
import { ibanDigits, isUaeIban, showIban } from "@/lib/hr/iban";

describe("IBAN", () => {
  // the example of the UAE's Central Bank and of ISO 13616's registry
  const example = "AE070331234567890123456";
  it("takes the registry's example, typed with or without spaces", () => {
    expect(isUaeIban(ibanDigits("ae07 0331 2345 6789 0123 456"))).toBe(true);
    expect(showIban(example)).toBe("AE07 0331 2345 6789 0123 456");
  });
  it.each([
    ["one digit wrong", "AE070331234567890123457"],
    ["two digits swapped", "AE070331234567890123465"],
    ["too short", "AE07033123456789012345"],
    ["another country's", "GB29NWBK60161331926819"],
    ["the drawing's zeros", "AE000000000000000000001"],
    ["nothing", ""],
  ])("refuses %s", (_, iban) => expect(isUaeIban(iban)).toBe(false));
});
