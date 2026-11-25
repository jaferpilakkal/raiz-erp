/** Every staff role, the same list as the database enum `user_role` (a unit test keeps them equal). */
export const ROLES = ["super_admin", "admission_officer", "academic_coordinator", "accountant"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super Admin",
  admission_officer: "Admission Officer",
  academic_coordinator: "Academic Coordinator",
  accountant: "Accountant",
};

export type AuthUser = { id: string; role: Role; isActive: boolean; institutionIds: readonly string[] };

export const ACTIONS = [
  "application.review",
  "application.approve",
  "application.unlock.details",
  "application.correct",
  "feePlan.unlock",
  "discount.unlock",
  "division.manage",
  "enrolment.allocate",
  "enrolment.changeStatus",
  "masters.manage",
  "staffAccess.manage",
  "sibling.search",
  "student.unlock.details",
  "document.read",
  // Phase 2, fee collection (requirements P2.1, ADR-028)
  "fee.read",
  "fee.collect",
  "fee.adjust",
  "fee.carry",
  "fee.refund",
  "receipt.cancel",
  "payment.log",
] as const;
export type Action = (typeof ACTIONS)[number];

/** Actions that apply to every institution (no scope needed). */
const GLOBAL: ReadonlySet<Action> = new Set(["sibling.search", "masters.manage", "staffAccess.manage"]);

const officer: Action[] = [
  "application.review",
  "application.approve",
  "application.unlock.details",
  "application.correct", // grade, type or date after approval: re-prices the plan, may undo an allocation (ADR-023)
  "feePlan.unlock",
  "discount.unlock",
  "enrolment.changeStatus", // assumption: officers own status changes (requirements §5)
  "sibling.search",
  "student.unlock.details",
  "document.read",
  // until the student has a division: the collection workflows check that (P2.1)
  "fee.read",
  "fee.collect",
  "fee.adjust",
];
const coordinator: Action[] = ["division.manage", "enrolment.allocate", "student.unlock.details", "document.read"];
const accountant: Action[] = ["fee.read", "fee.collect", "fee.adjust", "fee.carry", "payment.log"];

export const can: Record<Role, ReadonlySet<Action>> = {
  super_admin: new Set(ACTIONS),
  admission_officer: new Set(officer),
  academic_coordinator: new Set(coordinator),
  accountant: new Set(accountant),
};

export type AuthzError = { code: "inactive" | "forbidden" | "out_of_scope"; action: Action };
export type AuthzResult = { ok: true } | { ok: false; error: AuthzError };

export function authorize(user: AuthUser, action: Action, scope?: { institutionId: string }): AuthzResult {
  if (!user.isActive) return { ok: false, error: { code: "inactive", action } };
  if (!can[user.role].has(action)) return { ok: false, error: { code: "forbidden", action } };
  if (user.role === "super_admin" || GLOBAL.has(action)) return { ok: true };
  if (!scope || !user.institutionIds.includes(scope.institutionId)) {
    return { ok: false, error: { code: "out_of_scope", action } };
  }
  return { ok: true };
}

/** Institution ids a user may list; null means all (super admin). */
export function institutionsFor(user: AuthUser): readonly string[] | null {
  return user.role === "super_admin" ? null : user.institutionIds;
}
