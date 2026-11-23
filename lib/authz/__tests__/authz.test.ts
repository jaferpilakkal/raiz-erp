import { describe, expect, it } from "vitest";
import { ACTIONS, authorize, can, institutionsFor, type AuthUser, type Role } from "../index";

const A = "inst-a";
const B = "inst-b";
const u = (role: Role, over: Partial<AuthUser> = {}): AuthUser => ({
  id: "u1",
  role,
  isActive: true,
  institutionIds: [A],
  ...over,
});

describe("authorize matrix", () => {
  const roles: Role[] = ["super_admin", "admission_officer", "academic_coordinator"];
  for (const role of roles) {
    for (const action of ACTIONS) {
      it(`${role} × ${action} in own institution matches the permission table`, () => {
        expect(authorize(u(role), action, { institutionId: A }).ok).toBe(can[role].has(action));
      });
    }
  }

  it("super admin passes any institution and needs no staff_access", () => {
    expect(authorize(u("super_admin", { institutionIds: [] }), "application.approve", { institutionId: B }).ok).toBe(
      true,
    );
  });
  it("officer is refused outside assigned institutions with a typed error", () => {
    expect(authorize(u("admission_officer"), "application.approve", { institutionId: B })).toEqual({
      ok: false,
      error: { code: "out_of_scope", action: "application.approve" },
    });
  });
  it("coordinator cannot unlock fees, discounts or masters, or correct an approved form (ADR-003, ADR-023)", () => {
    for (const a of ["feePlan.unlock", "discount.unlock", "masters.manage", "application.correct"] as const) {
      expect(authorize(u("academic_coordinator"), a, { institutionId: A })).toMatchObject({
        ok: false,
        error: { code: "forbidden" },
      });
    }
  });
  it("coordinator can unlock student details and manage divisions", () => {
    expect(authorize(u("academic_coordinator"), "student.unlock.details", { institutionId: A }).ok).toBe(true);
    expect(authorize(u("academic_coordinator"), "division.manage", { institutionId: A }).ok).toBe(true);
  });
  it("inactive users are refused everything, even super admin", () => {
    expect(authorize(u("super_admin", { isActive: false }), "masters.manage")).toMatchObject({
      ok: false,
      error: { code: "inactive" },
    });
  });
  it("institution-bound actions without scope are refused", () => {
    expect(authorize(u("admission_officer"), "application.review")).toMatchObject({ ok: false });
  });
  it("sibling.search needs no scope (all institutions, minimal fields)", () => {
    expect(authorize(u("admission_officer"), "sibling.search").ok).toBe(true);
  });
  it("institutionsFor: null for super admin, assigned list otherwise", () => {
    expect(institutionsFor(u("super_admin"))).toBeNull();
    expect(institutionsFor(u("admission_officer", { institutionIds: [A, B] }))).toEqual([A, B]);
  });
});
