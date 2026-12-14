import { describe, expect, it } from "vitest";
import type { AuthUser, Role } from "@/lib/authz";
import { average, fillerOf, fills, periodText, pointsFor, type Held } from "../appraisal";

const user = (...grants: [Role, string][]): AuthUser => ({
  id: "u",
  superAdmin: false,
  grants: grants.map(([role, institutionId]) => ({ role, institutionId })),
  isActive: true,
  institutionIds: [],
});
const held = (...h: [Role, string][]): Held => h.map(([role, institutionId]) => ({ role, institutionId }));

describe("who fills in an appraisal (§3.11)", () => {
  it.each<[string, Held, string, string]>([
    ["a teacher", held(["teacher", "A"]), "academic_coordinator", "appraisal_teacher"],
    ["somebody without a login", [], "hr", "appraisal_other"],
    ["the accountant", held(["accountant", "A"]), "hr", "appraisal_other"],
    ["HR", held(["hr", "A"]), "super_admin", "appraisal_other"],
    ["a coordinator who teaches", held(["teacher", "A"], ["academic_coordinator", "A"]), "super_admin", "appraisal_teacher"], // prettier-ignore
  ])("%s", (_, h, filler, points) => {
    expect(fillerOf(h)).toBe(filler);
    expect(pointsFor(h)).toBe(points);
  });

  it("a coordinator where the person teaches, HR where they are employed, the super admin anybody's", () => {
    const teacher = { institutionId: "A", held: held(["teacher", "B"]) };
    const office = { institutionId: "A", held: [] };
    const hrs = { institutionId: "A", held: held(["hr", "A"]) };
    expect(fills(user(["academic_coordinator", "B"]), teacher)).toBe(true);
    expect(fills(user(["academic_coordinator", "A"]), teacher)).toBe(false);
    expect(fills(user(["hr", "A"]), teacher)).toBe(false);
    expect(fills(user(["hr", "A"]), office)).toBe(true);
    expect(fills(user(["hr", "B"]), office)).toBe(false);
    expect(fills(user(["hr", "A"]), hrs)).toBe(false);
    const admin = { ...user(), superAdmin: true };
    expect([teacher, office, hrs].every((p) => fills(admin, p))).toBe(true);
    expect(fills({ ...admin, isActive: false }, office)).toBe(false);
  });
});

it("the average has one decimal, halves up", () => {
  const of = (...marks: number[]) => average(marks.map((mark) => ({ point: "x", mark })));
  expect(of(4, 5, 4, 4, 4)).toBe("4.2");
  expect(of(4)).toBe("4.0");
  expect(of(4, 4, 4, 5)).toBe("4.3"); // 4.25
});

it("a period reads as the drawing's", () => {
  expect(periodText("2026-09", "2027-08")).toBe("Sep 2026 to Aug 2027");
  expect(periodText("2026-01", "2026-12")).toBe("Jan to Dec 2026");
  expect(periodText("2026-01", "2026-01")).toBe("Jan 2026");
});
