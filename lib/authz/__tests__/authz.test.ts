import { describe, expect, it } from "vitest";
import { userRole } from "@/lib/db/schema";
import {
  ACTIONS,
  ROLES,
  authorize,
  can,
  institutionsFor,
  may,
  roleText,
  type Action,
  type AuthUser,
  type Grant,
  type Role,
} from "../index";

const A = "inst-a";
const B = "inst-b";
const user = (grants: Grant[], over: Partial<AuthUser> = {}): AuthUser => ({
  id: "u1",
  isActive: true,
  superAdmin: false,
  grants,
  institutionIds: [...new Set(grants.map((g) => g.institutionId))],
  ...over,
});
const at = (role: Role, institutionId = A): Grant => ({ institutionId, role });
const superAdmin = (over: Partial<AuthUser> = {}) => user([], { superAdmin: true, ...over });
const ok = (u: AuthUser, a: Action, institutionId?: string) =>
  authorize(u, a, institutionId ? { institutionId } : undefined).ok;

describe("roles and the permission table", () => {
  it("covers the eight roles, the same list as the database enum user_role", () => {
    expect(ROLES).toEqual([
      "super_admin",
      "admission_officer",
      "academic_coordinator",
      "accountant",
      "institution_admin",
      "hr",
      "teacher",
      "transport_coordinator",
    ]);
    expect([...ROLES]).toEqual(userRole.enumValues);
  });
  it("authorize in the own institution matches the table, for every role and action", () => {
    for (const role of ROLES.filter((r) => r !== "super_admin")) {
      for (const action of ACTIONS) {
        expect([role, action, ok(user([at(role)]), action, A)]).toEqual([role, action, can[role].has(action)]);
      }
    }
  });
  it("the accountant reads fees and the payments log, refunds (owner, 8 Dec 2026), keeps the books and reads the salary sheet, nothing else", () => {
    expect([...can.accountant].sort()).toEqual(["accounts.use", "fee.read", "fee.refund", "hr.sheet", "payment.log"]);
  });
  it("the officer holds fee collection, carry, the log and asking for a refund; refunding is the accountant's and the admins', cancelling the admins'", () => {
    for (const a of ["fee.read", "fee.collect", "fee.adjust", "fee.carry", "payment.log"] as const) {
      expect(can.admission_officer.has(a)).toBe(true);
    }
    const admin = (role: string) => role === "super_admin" || role === "institution_admin";
    for (const role of ROLES) {
      expect([role, can[role].has("receipt.cancel")]).toEqual([role, admin(role)]);
      expect([role, can[role].has("fee.refund")]).toEqual([role, admin(role) || role === "accountant"]);
      expect([role, can[role].has("refund.request")]).toEqual([role, admin(role) || role === "admission_officer"]);
    }
  });
  it("the admission letter prints the fees: officers and the admins open it, no coordinator (ADR-067)", () => {
    for (const role of ROLES)
      expect([role, can[role].has("letter.read")]).toEqual([
        role,
        ["super_admin", "admission_officer", "institution_admin"].includes(role),
      ]);
    expect(can.academic_coordinator.has("document.read")).toBe(true); // ID and OT cards stay theirs
  });
  it("the books are kept by the accountant and the admins, each in their own institution (plan M17, decision 13)", () => {
    for (const role of ROLES)
      expect([role, can[role].has("accounts.use")]).toEqual([
        role,
        ["super_admin", "accountant", "institution_admin"].includes(role),
      ]);
    expect(ok(user([at("accountant")]), "accounts.use", A)).toBe(true);
    expect(ok(user([at("accountant")]), "accounts.use", B)).toBe(false);
  });
  it("the coordinator holds no fee action, the permissions Phase 1 gave them, and teachers' list, leave and appraisals", () => {
    expect([...can.academic_coordinator].sort()).toEqual([
      "appraisal.fill",
      "circular.post",
      "class.cover",
      "division.manage",
      "document.read",
      "enrolment.allocate",
      "leave.enter",
      "rereg.stays",
      "student.unlock.details",
      "teachers.manage",
    ]);
  });
  it("the institution admin holds everything but masters.manage, accounts.manage, hr.manage, appraisal.fill and class.teach; staff.manage and institution.settings are admin only", () => {
    const notTheirs = ["masters.manage", "accounts.manage", "hr.manage", "appraisal.fill", "class.teach"];
    expect([...can.institution_admin].sort()).toEqual(ACTIONS.filter((a) => !notTheirs.includes(a)).sort());
    for (const a of ["staff.manage", "institution.settings"] as const) {
      for (const role of ROLES) expect(can[role].has(a)).toBe(role === "super_admin" || role === "institution_admin");
    }
    for (const a of ["masters.manage", "accounts.manage"] as const)
      for (const role of ROLES) expect([role, a, can[role].has(a)]).toEqual([role, a, role === "super_admin"]);
  });
  it("HR is done by HR and the super admin; the institution admin reads, the accountant opens the sheet, a teacher only their class (plan M18, decision 9)", () => {
    const holders = (a: Action) => ROLES.filter((r) => can[r].has(a)).sort();
    expect(holders("hr.read")).toEqual(["hr", "institution_admin", "super_admin"]);
    expect(holders("hr.manage")).toEqual(["hr", "super_admin"]);
    expect(holders("hr.sheet")).toEqual(["accountant", "hr", "institution_admin", "super_admin"]);
    expect(holders("leave.enter")).toEqual(["academic_coordinator", "hr", "institution_admin", "super_admin"]);
    expect(holders("appraisal.fill")).toEqual(["academic_coordinator", "hr", "super_admin"]);
    expect([...can.teacher]).toEqual(["class.teach"]);
    expect([...can.hr].sort()).toEqual(["appraisal.fill", "hr.manage", "hr.read", "hr.sheet", "leave.enter"]);
    expect(ok(user([at("hr", A)]), "hr.manage", A)).toBe(true);
    expect(authorize(user([at("hr", A)]), "hr.manage", { institutionId: B })).toMatchObject({
      ok: false,
      error: { code: "out_of_scope" },
    });
  });
  it("transport is kept by its coordinator and the admins, who do nothing else with it (stage 3, decision 14)", () => {
    expect([...can.transport_coordinator]).toEqual(["transport.manage"]);
    expect(ROLES.filter((r) => can[r].has("transport.manage")).sort()).toEqual([
      "institution_admin",
      "super_admin",
      "transport_coordinator",
    ]);
  });
  it("who reads a form's Activity, which tells of its fee changes, or what a child who left owes reads fees", () => {
    for (const a of ["application.review", "enrolment.changeStatus"] as const)
      for (const role of ROLES.filter((r) => can[r].has(a))) expect([role, a, can[role].has("fee.read")]).toEqual([role, a, true]); // prettier-ignore
  });
  it("coordinator cannot unlock fees, discounts or masters, or correct an approved form (ADR-003, ADR-023)", () => {
    for (const a of ["feePlan.unlock", "discount.unlock", "masters.manage", "application.correct"] as const) {
      expect(authorize(user([at("academic_coordinator")]), a, { institutionId: A })).toMatchObject({
        ok: false,
        error: { code: "forbidden" },
      });
    }
  });
});

describe("authorize per grant", () => {
  it("officer of X collects in X, not in Y (a typed error)", () => {
    const u = user([at("admission_officer", A)]);
    expect(ok(u, "fee.collect", A)).toBe(true);
    expect(authorize(u, "fee.collect", { institutionId: B })).toEqual({
      ok: false,
      error: { code: "out_of_scope", action: "fee.collect" },
    });
  });
  it("accountant in X and officer in Y reads X and collects in Y, not in X", () => {
    const u = user([at("accountant", A), at("admission_officer", B)]);
    expect(ok(u, "fee.read", A)).toBe(true);
    expect(ok(u, "fee.read", B)).toBe(true);
    expect(ok(u, "fee.collect", B)).toBe(true);
    expect(authorize(u, "fee.collect", { institutionId: A })).toMatchObject({
      ok: false,
      error: { code: "out_of_scope" },
    });
    expect(institutionsFor(u, "fee.read")).toEqual([A, B]);
    expect(institutionsFor(u, "fee.collect")).toEqual([B]);
    expect(institutionsFor(u, "application.review")).toEqual([B]);
  });
  it("the accountant cannot collect, change or carry", () => {
    const u = user([at("accountant")]);
    for (const a of ["fee.collect", "fee.adjust", "fee.carry"] as const) {
      expect(authorize(u, a, { institutionId: A })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    }
    expect(ok(u, "payment.log", A)).toBe(true);
  });
  it("the accountant refunds in their institution, not another, never cancels and never asks", () => {
    const u = user([at("accountant", A)]);
    expect(ok(u, "fee.refund", A)).toBe(true);
    expect(authorize(u, "fee.refund", { institutionId: B })).toEqual({
      ok: false,
      error: { code: "out_of_scope", action: "fee.refund" },
    });
    expect(institutionsFor(u, "fee.refund")).toEqual([A]);
    for (const a of ["receipt.cancel", "refund.request"] as const) {
      for (const at of [A, B])
        expect(authorize(u, a, { institutionId: at })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    }
  });
  it("the officer carries, reads the log and asks for a refund in their institution; cannot refund or cancel", () => {
    const u = user([at("admission_officer")]);
    expect(ok(u, "fee.carry", A)).toBe(true);
    expect(ok(u, "payment.log", A)).toBe(true);
    expect(ok(u, "refund.request", A)).toBe(true);
    expect(authorize(u, "refund.request", { institutionId: B })).toMatchObject({
      ok: false,
      error: { code: "out_of_scope" },
    });
    expect(ok(u, "fee.refund", A)).toBe(false);
    expect(ok(u, "receipt.cancel", A)).toBe(false);
  });
  it("the institution admin refunds and cancels in their institution, not the other, and has no masters.manage", () => {
    const u = user([at("institution_admin", A)]);
    for (const a of ["fee.refund", "receipt.cancel", "institution.settings", "staff.manage"] as const) {
      expect(ok(u, a, A)).toBe(true);
      expect(authorize(u, a, { institutionId: B })).toMatchObject({ ok: false, error: { code: "out_of_scope" } });
    }
    expect(authorize(u, "masters.manage")).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(may(u, "masters.manage")).toBe(false);
  });
  it("a Super Admin with no grants may everything", () => {
    const u = superAdmin();
    for (const a of ACTIONS) {
      expect(ok(u, a, B)).toBe(true);
      expect(ok(u, a)).toBe(true);
      expect(may(u, a)).toBe(true);
    }
    expect(institutionsFor(u, "fee.read")).toBeNull();
  });
  it("inactive users are refused everything, even a Super Admin", () => {
    expect(authorize(superAdmin({ isActive: false }), "masters.manage")).toMatchObject({
      ok: false,
      error: { code: "inactive" },
    });
    expect(may(superAdmin({ isActive: false }), "fee.read")).toBe(false);
  });
  it("a scoped action without a scope is refused; a global one needs the action in any grant", () => {
    expect(authorize(user([at("admission_officer")]), "application.review")).toMatchObject({
      ok: false,
      error: { code: "out_of_scope" },
    });
    expect(ok(user([at("admission_officer")]), "sibling.search")).toBe(true);
    expect(ok(user([at("accountant")]), "sibling.search")).toBe(false);
    expect(ok(user([]), "sibling.search")).toBe(false);
  });
  it("two roles at one institution add up", () => {
    const u = user([at("accountant"), at("academic_coordinator")]);
    expect(ok(u, "fee.read", A)).toBe(true);
    expect(ok(u, "enrolment.allocate", A)).toBe(true);
    expect(ok(u, "fee.collect", A)).toBe(false);
  });
});

describe("may and institutionsFor", () => {
  it("may: any grant whose role has the action", () => {
    const u = user([at("accountant", A), at("academic_coordinator", B)]);
    expect(may(u, "fee.read")).toBe(true);
    expect(may(u, "division.manage")).toBe(true);
    expect(may(u, "application.review")).toBe(false);
  });
  it("institutionsFor: null for a Super Admin, the institutions whose grant has the action otherwise", () => {
    expect(institutionsFor(superAdmin(), "application.review")).toBeNull();
    const u = user([at("admission_officer", A), at("admission_officer", B), at("accountant", B)]);
    expect(institutionsFor(u, "application.review")).toEqual([A, B]);
    expect(institutionsFor(user([at("accountant", A)]), "application.review")).toEqual([]);
  });
});

describe("no way round the grants", () => {
  it("a stray super_admin grant row gives nothing (Super Admin is the profile's alone)", () => {
    const u = user([at("super_admin", A)]);
    for (const a of ACTIONS) expect(ok(u, a, A), a).toBe(false);
    expect(may(u, "masters.manage")).toBe(false);
    expect(institutionsFor(u, "fee.read")).toEqual([]);
  });
  it("every role's scoped action is refused at an institution where it holds no grant", () => {
    const global: Action[] = ["sibling.search", "masters.manage"];
    for (const r of ROLES.filter((x) => x !== "super_admin"))
      for (const a of ACTIONS.filter((x) => !global.includes(x)))
        expect(ok(user([at(r, A)]), a, B), `${r} ${a}`).toBe(false);
  });
});

describe("the menu's role line", () => {
  it("names each role once, as it is written elsewhere", () => {
    expect(roleText(superAdmin())).toBe("Super Admin");
    expect(roleText(user([at("accountant", A), at("admission_officer", A), at("accountant", B)]))).toBe(
      "Admission Officer, Accountant",
    );
  });
});

// The rights table of the Teachers portal (docs/plans/stage-2.md, T0) and what came after it: each later change adds its rows.
describe("the Teachers portal's rights, and later ones", () => {
  const TABLE: [Action, Role[]][] = [
    ["teachers.manage", ["super_admin", "academic_coordinator", "institution_admin"]],
    ["leave.enter", ["super_admin", "academic_coordinator", "institution_admin", "hr"]],
    ["class.teach", ["super_admin", "teacher"]], // and the class must be theirs that day (classAccess)
    ["class.cover", ["super_admin", "academic_coordinator", "institution_admin"]],
    ["circular.post", ["super_admin", "academic_coordinator", "institution_admin"]],
    ["student.health", ["super_admin", "admission_officer", "institution_admin"]], // gap 2: not the coordinator
    ["appraisal.fill", ["super_admin", "academic_coordinator", "hr"]], // not the institution admin
    ["student.unlock.details", ["super_admin", "admission_officer", "academic_coordinator", "institution_admin"]],
    ["hr.manage", ["super_admin", "hr"]],
    // re-registration (stage 5, decision 9)
    ["rereg.open", ["super_admin", "institution_admin"]],
    ["rereg.stays", ["super_admin", "academic_coordinator", "institution_admin"]],
    ["rereg.manage", ["super_admin", "admission_officer", "institution_admin"]],
    ["yearend.decide", ["super_admin", "institution_admin"]],
  ];
  it.each(TABLE)("%s is held by the roles of the table, each at its own institution", (action, roles) => {
    for (const role of ROLES) {
      const u = role === "super_admin" ? superAdmin() : user([at(role)]);
      expect([role, ok(u, action, A)]).toEqual([role, roles.includes(role)]);
      expect([role, ok(u, action, B)]).toEqual([role, role === "super_admin"]);
    }
  });
});
