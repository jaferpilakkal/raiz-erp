import type { AuthUser, Role } from "@/lib/authz";

/** The `superAdmin` and `grants` of a test user holding one role at each of the institutions (a Super Admin: global). */
export function rolesFor(role: Role, institutionIds: readonly string[]): Pick<AuthUser, "superAdmin" | "grants"> {
  return role === "super_admin"
    ? { superAdmin: true, grants: [] }
    : { superAdmin: false, grants: institutionIds.map((institutionId) => ({ institutionId, role })) };
}
