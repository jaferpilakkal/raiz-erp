import { describe, expect, it } from "vitest";
import { childName } from "../labels";

const child = (studentId: string, name: string) => ({ studentId, name });

describe("what a family's pages call a child", () => {
  const aisha = child("1", "Aisha Noor Example");
  const bilal = child("2", "Bilal Example");

  it("is the first name while no other child has it", () => {
    expect([aisha, bilal].map((c) => childName(c, [aisha, bilal]))).toEqual(["Aisha", "Bilal"]);
    expect(childName(aisha, [aisha])).toBe("Aisha");
  });

  it("is the whole name for each of two who share the first, and for them alone", () => {
    const other = child("3", "Aisha Mariam Example");
    const all = [aisha, bilal, other];
    expect(all.map((c) => childName(c, all))).toEqual(["Aisha Noor Example", "Bilal", "Aisha Mariam Example"]);
  });

  it("does not take a child's own other year for another child", () => {
    expect(childName(aisha, [aisha, { ...aisha }, bilal])).toBe("Aisha");
  });
});
