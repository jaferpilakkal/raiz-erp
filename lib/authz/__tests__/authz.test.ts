import { describe, expect, it } from "vitest";
import { userRole } from "@/lib/db/schema";
import { ACTIONS, ROLES, authorize, can, institutionsFor, type Action, type AuthUser, type Role } from "../index";

const A = "inst-a";
const B = "inst-b";
const u = (role: Role, over: Partial<AuthUser> = {}): AuthUser => ({
  id: "u1",
  role,
  isActive: true,
  institutionIds: [A],
  ...over,
});
const row = (superAdmin: number, accountant: number, officer: number, coordinator: number): Record<Role, boolean> => ({
  super_admin: !!superAdmin,
  accountant: !!accountant,
  admission_officer: !!officer,
  academic_coordinator: !!coordinator,
});

describe("authorize matrix", () => {
  it("covers the four roles, the same list as the database enum user_role", () => {
    expect(ROLES).toEqual(["super_admin", "admission_officer", "academic_coordinator", "accountant"]);
    expect([...ROLES]).toEqual(userRole.enumValues);
  });
  for (const role of ROLES) {
    for (const action of ACTIONS) {
      it(`${role} × ${action} in own institution matches the permission table`, () => {
        expect(authorize(u(role), action, { institutionId: A }).ok).toBe(can[role].has(action));
      });
    }
  }

  // requirements P2.1, row by row; the officer's "until a division" is a workflow check (M11, M12), not authz.
  const P21: [string, Action[], Record<Role, boolean>][] = [
    ["Find students, see fees", ["fee.read"], row(1, 1, 1, 0)],
    ["Collect fee", ["fee.collect"], row(1, 1, 1, 0)],
    ["Untick months, add a fee, change an amount", ["fee.adjust"], row(1, 1, 1, 0)],
    ["Carry overpaid to the next term", ["fee.carry"], row(1, 1, 0, 0)],
    ["Refund, cancel a receipt", ["fee.refund", "receipt.cancel"], row(1, 0, 0, 0)],
    ["Payments log and its CSV", ["payment.log"], row(1, 1, 0, 0)],
    ["Receipt settings", ["masters.manage"], row(1, 0, 0, 0)],
  ];
  for (const [label, actions, expected] of P21) {
    it(`P2.1 "${label}"`, () => {
      for (const role of ROLES) {
        for (const action of actions) {
          expect([role, action, authorize(u(role), action, { institutionId: A }).ok]).toEqual([
            role,
            action,
            expected[role],
          ]);
        }
      }
    });
  }
  const FEE: Action[] = [
    "fee.read",
    "fee.collect",
    "fee.adjust",
    "fee.carry",
    "fee.refund",
    "receipt.cancel",
    "payment.log",
  ];
  it("the seven fee actions exist and are institution-scoped", () => {
    for (const a of FEE) {
      expect(ACTIONS).toContain(a);
      for (const role of ROLES.filter((r) => r !== "super_admin" && can[r].has(a))) {
        expect(authorize(u(role), a, { institutionId: B })).toMatchObject({
          ok: false,
          error: { code: "out_of_scope" },
        });
      }
    }
  });
  it("refund and cancel belong to the super admin only", () => {
    for (const role of ROLES) {
      expect(can[role].has("fee.refund")).toBe(role === "super_admin");
      expect(can[role].has("receipt.cancel")).toBe(role === "super_admin");
    }
  });
  it("the coordinator holds no fee action", () => {
    for (const a of FEE) expect(can.academic_coordinator.has(a)).toBe(false);
  });
  it("the accountant holds no Phase 1 action", () => {
    expect([...can.accountant].sort()).toEqual(["fee.adjust", "fee.carry", "fee.collect", "fee.read", "payment.log"]);
  });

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
  it("accountant is scoped to their institutions like the other roles", () => {
    expect(authorize(u("accountant"), "fee.collect", { institutionId: A }).ok).toBe(true);
    expect(authorize(u("accountant"), "fee.collect", { institutionId: B })).toEqual({
      ok: false,
      error: { code: "out_of_scope", action: "fee.collect" },
    });
    expect(authorize(u("accountant"), "fee.read")).toMatchObject({ ok: false, error: { code: "out_of_scope" } });
  });
  it("institutionsFor: null for super admin, assigned list otherwise", () => {
    expect(institutionsFor(u("super_admin"))).toBeNull();
    expect(institutionsFor(u("admission_officer", { institutionIds: [A, B] }))).toEqual([A, B]);
  });
});
