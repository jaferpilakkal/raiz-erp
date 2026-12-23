import { describe, expect, it } from "vitest";
import { firstContact, signInAddress } from "../family";

describe("a family's sign-in (ADR-059)", () => {
  it("is made under an address of ours, built from the family's id", () => {
    expect(signInAddress("0000-1")).toBe("family-0000-1@parents.raiz.invalid");
  });
  it("addresses the father, else the mother, else nobody (gap 3)", () => {
    const father = { relation: "father" as const, fullName: "Imran" };
    const mother = { relation: "mother" as const, fullName: "Sana" };
    expect(firstContact([mother, father])).toBe("Imran");
    expect(firstContact([mother])).toBe("Sana");
    expect(firstContact([])).toBeNull();
  });
});
