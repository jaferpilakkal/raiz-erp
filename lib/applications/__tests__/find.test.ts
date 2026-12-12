import { describe, expect, it } from "vitest";
import { matchesStudent } from "@/lib/applications/find";

const m = (q: string, name: string, admissionNo: string | null = null) => matchesStudent(q, { name, admissionNo });

describe("matchesStudent (F1 find box)", () => {
  const names = ["Muhammad Imran", "Muhannad Saleh", "Layla Muhanna"];
  it("matches the start of a name word, case-insensitively", () => {
    expect(names.filter((n) => m("muha", n))).toEqual(names);
    expect(names.filter((n) => m("MUHA", n))).toEqual(names);
    expect(names.filter((n) => m("muham", n))).toEqual(["Muhammad Imran"]);
  });
  it("does not match the middle of a word", () => {
    expect(m("imr", "Muhammad Imran")).toBe(true);
    expect(m("mad", "Muhammad Imran")).toBe(false);
  });
  it("keeps matching as a full name is typed, from the start of any word on", () => {
    for (const q of ["muhammad ", "muhammad i", "Muhammad  Imran"]) expect(m(q, "Muhammad Imran")).toBe(true);
    expect(m("imran ali", "Muhammad Imran Ali")).toBe(true);
    expect(m("muhammad ali", "Muhammad Imran Ali")).toBe(false);
    expect(m("ammad im", "Muhammad Imran")).toBe(false);
  });
  it("matches an admission number by its start or its last digits", () => {
    expect(m("RZ-2026", "Aisha Khan", "RZ-2026-054")).toBe(true);
    expect(m("rz-2026", "Aisha Khan", "RZ-2026-054")).toBe(true);
    expect(m("054", "Aisha Khan", "RZ-2026-054")).toBe(true);
    expect(m("2026", "Aisha Khan", "RZ-2026-054")).toBe(false);
  });
  it("matches everyone on an empty or blank query, and trims", () => {
    expect(m("", "Aisha Khan")).toBe(true);
    expect(m("   ", "Aisha Khan")).toBe(true);
    expect(m("  aish ", "Aisha Khan")).toBe(true);
  });
  it("never throws on a null admission number", () => {
    expect(m("054", "Aisha Khan", null)).toBe(false);
  });
});
