/** Every staff role, the same list as the database enum `user_role` (a unit test keeps them equal). */
export const ROLES = [
  "super_admin",
  "admission_officer",
  "academic_coordinator",
  "accountant",
  "institution_admin",
  "hr",
  "teacher",
  "transport_coordinator",
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super Admin",
  admission_officer: "Admission Officer",
  academic_coordinator: "Academic Coordinator",
  accountant: "Accountant",
  institution_admin: "Institution Admin",
  hr: "HR",
  teacher: "Teacher",
  transport_coordinator: "Transport Coordinator",
};

/** One role at one institution (staff_access). Super Admin is not a grant: it is global (`AuthUser.superAdmin`). */
export type Grant = { institutionId: string; role: Role };

/** `institutionIds`: every institution with a grant, kept so the lists' code reads as before. */
export type AuthUser = {
  id: string;
  isActive: boolean;
  superAdmin: boolean;
  grants: readonly Grant[];
  institutionIds: readonly string[];
};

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
  "staff.manage",
  "institution.settings",
  "sibling.search",
  "student.unlock.details",
  "document.read", // ID and OT cards, the leaving certificate
  "letter.read", // the admission letter prints the fees, so not the coordinator (ADR-067)
  // Phase 2, fee collection (requirements P2.1, ADR-028)
  "fee.read",
  "fee.collect",
  "fee.adjust",
  "fee.carry",
  "fee.refund",
  "receipt.cancel",
  "refund.request", // the officer asks; whoever holds fee.refund approves or declines (owner, 8 Dec 2026)
  "payment.log",
  // the Accounts portal (plan M17, decision 13)
  "accounts.use",
  "accounts.manage", // go-live, opening balances, money accounts, directors, adjustments, both institutions together
  // the HR portal (plan M18, decision 9)
  "hr.read", // staff records, leave, salaries, appraisals and warnings
  "hr.manage",
  "hr.sheet", // a finalized month's salary sheet
  "leave.enter", // a teacher's, for the coordinator and the institution admin; anyone's needs hr.manage
  "appraisal.fill", // whose is decided by the person's roles
  // the Teachers portal (stage 2, decision 11)
  "teachers.manage", // the teachers list: who holds the Teacher role there
  "class.teach", // never enough alone: the class must be theirs that day (lib/db/teachers/classes.ts, `classAccess`)
  "class.cover", // a class with no teacher, or whose teacher is away that day: never enough alone either
  "circular.post", // for parents and for teachers (T5)
  "student.health",
  // the Transportation portal (stage 3, decision 14)
  "transport.manage",
  // Families, for the office (stage 4, decision 10)
  "family.manage",
  // re-registration (stage 5, decision 9)
  "rereg.open", // the window of an institution's next year (Y1)
  "rereg.stays", // who stays in the same grade (Y2)
  "rereg.manage", // answers for a parent who calls (Y5)
  "yearend.decide", // the Year end page: a child nobody answered for (Y9)
] as const;
export type Action = (typeof ACTIONS)[number];

/** Actions that apply to every institution (no scope needed). */
const GLOBAL: ReadonlySet<Action> = new Set(["sibling.search", "masters.manage"]);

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
  "student.health",
  "family.manage",
  "document.read",
  "letter.read",
  "fee.read",
  "fee.collect",
  "fee.adjust",
  "fee.carry",
  "refund.request",
  "payment.log",
  "rereg.manage",
];
const coordinator: Action[] = [
  "division.manage",
  "enrolment.allocate",
  "student.unlock.details",
  "document.read",
  "leave.enter",
  "appraisal.fill",
  "teachers.manage",
  "class.cover",
  "circular.post",
  "rereg.stays",
];
// refunds, never cancels a receipt (owner, 8 Dec 2026; before that read-only)
const accountant: Action[] = ["fee.read", "fee.refund", "payment.log", "accounts.use", "hr.sheet"];
const hr: Action[] = ["hr.read", "hr.manage", "hr.sheet", "leave.enter", "appraisal.fill"];
// in HR the institution admin reads, and enters teachers' leave (the HR drawing, H0 and H14)
const notTheInstitutionAdmins: readonly Action[] = [
  "masters.manage",
  "accounts.manage",
  "hr.manage",
  "appraisal.fill",
  "class.teach",
];
const institutionAdmin: Action[] = ACTIONS.filter((a) => !notTheInstitutionAdmins.includes(a));

/** What each role may do; read through `authorize`, `may` and `institutionsFor`, never by a page. */
export const can: Record<Role, ReadonlySet<Action>> = {
  super_admin: new Set(ACTIONS),
  admission_officer: new Set(officer),
  academic_coordinator: new Set(coordinator),
  accountant: new Set(accountant),
  institution_admin: new Set(institutionAdmin),
  hr: new Set(hr),
  teacher: new Set(["class.teach"]),
  transport_coordinator: new Set(["transport.manage"]),
};

/** A grant's role has the action. A `super_admin` grant row gives nothing: Super Admin is `user_profile.role` alone. */
const holds = (g: Grant, action: Action) => g.role !== "super_admin" && can[g.role].has(action);

export type AuthzError = { code: "inactive" | "forbidden" | "out_of_scope"; action: Action };
export type AuthzResult = { ok: true } | { ok: false; error: AuthzError };

export function authorize(user: AuthUser, action: Action, scope?: { institutionId: string }): AuthzResult {
  if (!user.isActive) return { ok: false, error: { code: "inactive", action } };
  if (user.superAdmin) return { ok: true };
  const holding = user.grants.filter((g) => holds(g, action));
  if (!holding.length) return { ok: false, error: { code: "forbidden", action } };
  if (GLOBAL.has(action)) return { ok: true };
  if (!scope || !holding.some((g) => g.institutionId === scope.institutionId)) {
    return { ok: false, error: { code: "out_of_scope", action } };
  }
  return { ok: true };
}

/** Whether the user may do the action in any institution (a Super Admin, or any grant whose role has it). */
export function may(user: AuthUser, action: Action): boolean {
  return user.isActive && (user.superAdmin || user.grants.some((g) => holds(g, action)));
}

/** Institution ids where a user may do the action; null means all (Super Admin). */
export function institutionsFor(user: AuthUser, action: Action): readonly string[] | null {
  if (user.superAdmin) return null;
  return [...new Set(user.grants.filter((g) => holds(g, action)).map((g) => g.institutionId))];
}

/** Institutions where the user may do any of the actions; null means all (Super Admin). */
export function institutionsForAny(user: AuthUser, actions: readonly Action[]): string[] | null {
  const all = actions.map((a) => institutionsFor(user, a));
  return all.some((x) => x === null) ? null : [...new Set(all.flatMap((x) => x ?? []))];
}

/** The user's distinct roles, "super_admin" first when they are one: what the shell and the dashboard say they are. */
export function rolesOf(user: AuthUser): Role[] {
  const held = new Set(user.grants.map((g) => g.role));
  return [
    ...(user.superAdmin ? (["super_admin"] as Role[]) : []),
    ...ROLES.filter((r) => r !== "super_admin" && held.has(r)),
  ];
}

/** "Admission Officer, Accountant": the sidebar's role line. */
export function roleText(user: AuthUser): string {
  return rolesOf(user)
    .map((r) => ROLE_LABEL[r])
    .join(", ");
}
