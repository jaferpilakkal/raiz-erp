import type { AuthUser, Role } from "@/lib/authz";

/** The `superAdmin` and `grants` of a test user holding one role at each of the institutions (a Super Admin: global). */
export function rolesFor(role: Role, institutionIds: readonly string[]): Pick<AuthUser, "superAdmin" | "grants"> {
  return role === "super_admin"
    ? { superAdmin: true, grants: [] }
    : { superAdmin: false, grants: institutionIds.map((institutionId) => ({ institutionId, role })) };
}

/** A whole `AuthUser` holding one role at each of the institutions (a Super Admin: global), for workflows that take the actor. */
export function authUserFor(id: string, role: Role, ...institutionIds: string[]): AuthUser {
  return { id, isActive: true, institutionIds, ...rolesFor(role, institutionIds) };
}
