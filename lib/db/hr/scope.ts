// The institution an HR screen is about: each employs and pays its own people (plan M18).
import { asc, eq, inArray } from "drizzle-orm";
import { institutionsFor, type Action, type AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { today } from "@/lib/db/applications";
import { institution, staffEmployment } from "@/lib/db/schema";
import { employmentOn } from "@/lib/hr/days";
import { employmentsOf } from "./staff";

export type HrOf = { id: string; name: string };

/** The institutions where the user may do one of `actions` and the one chosen (`?institution=`, else the first); null for nobody's. */
export async function hrScope(
  user: AuthUser,
  chosen?: string,
  actions: Action[] = ["hr.read"],
): Promise<{ all: HrOf[]; one: HrOf } | null> {
  const of = actions.map((action) => institutionsFor(user, action)); // null: every institution
  const ids = of.includes(null) ? null : of.flatMap((own) => [...own!]);
  const all = await db()
    .select({ id: institution.id, name: institution.name })
    .from(institution)
    .where(ids ? inArray(institution.id, ids) : undefined)
    .orderBy(asc(institution.name));
  return all.length ? { all, one: all.find((i) => i.id === chosen) ?? all[0] } : null;
}

/** The institution of an employment; null when there is no such record. */
const of = async (employmentId: string) =>
  (
    await db()
      .select({ id: staffEmployment.institutionId, staffId: staffEmployment.staffId })
      .from(staffEmployment)
      .where(eq(staffEmployment.id, employmentId))
  )[0];
export const staffInstitution = async (employmentId: string): Promise<string | null> =>
  (await of(employmentId))?.id ?? null;

/** Whose HR corrects what is the person's own (H3): the institution that employs them now, else the last one that did. */
export async function personInstitution(employmentId: string): Promise<string | null> {
  const m = await of(employmentId);
  return (m && employmentOn(await employmentsOf(m.staffId), today())?.institutionId) ?? null;
}
