import { institutionsFor, type AuthUser, type Grant } from "@/lib/authz";
import { db, type Db, type Tx } from "@/lib/db/client";
import { institution } from "@/lib/db/schema";

// The rules of giving roles (docs/plans/roles.md, decision 6; ADR-040), shared by the Staff screen's save and its invite.

export type StaffResult = { ok: true } | { ok: false; error: { code: string; message: string } };
export const staffFail = (code: string, message: string): StaffResult => ({ ok: false, error: { code, message } });

export const ADMIN_OF_ALL = "Admin of every institution is a Super Admin";

/** Every institution id. */
export async function allInstitutionIds(q: Db | Tx = db()): Promise<string[]> {
  return (await q.select({ id: institution.id }).from(institution)).map((i) => i.id);
}

/** The institutions whose lines the actor may write: all for a Super Admin, else where they hold `staff.manage`. */
export async function managedBy(actor: AuthUser): Promise<string[]> {
  const own = institutionsFor(actor, "staff.manage");
  return own ? [...own] : allInstitutionIds();
}

/** One role once per institution. */
export function distinct(grants: readonly Grant[]): Grant[] {
  const seen = new Set<string>();
  return grants.filter((g) => {
    const k = `${g.institutionId}/${g.role}`;
    return !seen.has(k) && !!seen.add(k);
  });
}

/**
 * The rules about who gets what, checked on the whole result of a save or invite: `grants` are all the person will
 * hold afterwards (the lines the actor cannot see included). A Super Admin holds no grants: they work everywhere.
 */
export async function checkResult(
  final: { superAdmin: boolean; grants: readonly Grant[] },
  q: Db | Tx = db(),
  /** On a staff record the last role can go: the login then opens only My page (B4). */
  mayEnd = false,
): Promise<StaffResult | null> {
  if (final.superAdmin) return null;
  if (!final.grants.length)
    return mayEnd ? null : staffFail("no_role", "Give at least one role, or make them a Super Admin.");
  const all = await allInstitutionIds(q);
  if (all.length && all.every((i) => final.grants.some((g) => g.institutionId === i && g.role === "institution_admin")))
    return staffFail("admin_of_all", ADMIN_OF_ALL);
  return null;
}

/** What the actor may write: Super Admin is a Super Admin's to give, and every line must be one they manage. */
export function checkReach(
  actor: AuthUser,
  managed: readonly string[],
  want: { superAdmin: boolean; grants: readonly Grant[] },
): StaffResult | null {
  if (want.superAdmin && !actor.superAdmin) return staffFail("forbidden", "Only a Super Admin makes a Super Admin.");
  if (want.grants.some((g) => !managed.includes(g.institutionId)))
    return staffFail("forbidden", "You can give roles only in your own institutions.");
  return null;
}
