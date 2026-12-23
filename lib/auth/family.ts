import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db/client";
import { familyScope } from "@/lib/db/family/children";
import { family, familyLogin, guardian } from "@/lib/db/schema";
import { supabaseServer } from "./supabase";

/**
 * The address a family's Supabase sign-in is made under (ADR-059): a parent may also be a staff member, and Supabase
 * keeps one sign-in per email. Never shown, never mailed.
 */
export const signInAddress = (familyId: string) => `family-${familyId}@parents.raiz.invalid`;

/** Who the family is addressed as (stage 4, gap 3): the father when there is one, else the mother. */
export const firstContact = (guardians: { relation: "father" | "mother"; fullName: string }[]) =>
  (guardians.find((g) => g.relation === "father") ?? guardians.find((g) => g.relation === "mother"))?.fullName ?? null;

export type FamilyUser = { userId: string; familyId: string; email: string; name: string | null };

/**
 * The signed-in family, or null: a staff session gives null here, as a family's does in `getUser`, and so does a family
 * with no child left to show (gap 5, `familyYears`).
 */
export const getFamily = cache(async (): Promise<FamilyUser | null> => {
  const { data } = await (await supabaseServer()).auth.getUser();
  if (!data.user) return null;
  const [f] = await db()
    .select({ familyId: family.id, email: family.loginEmail })
    .from(familyLogin)
    .innerJoin(family, eq(family.id, familyLogin.familyId))
    .where(and(eq(familyLogin.userId, data.user.id), isNull(familyLogin.closedAt)));
  if (!f?.email || !(await familyScope(f)).length) return null;
  const parents = await db()
    .select({ relation: guardian.relation, fullName: guardian.fullName })
    .from(guardian)
    .where(eq(guardian.familyId, f.familyId));
  return { userId: data.user.id, familyId: f.familyId, email: f.email, name: firstContact(parents) };
});

export async function requireFamily(): Promise<FamilyUser> {
  const user = await getFamily();
  if (!user) redirect("/family/sign-in");
  return user;
}

/**
 * Whom the page Nomod sends a payer back to is for (P5): the signed-in family whose payment it is. A family that has
 * just paid its last child's last debt has its login closed by that very payment: the sign-in that asked for it still
 * hears what became of it (`closed`), and nothing else opens to it. `other` for anybody else's, `signed_out` for no
 * sign-in at all.
 */
export async function payerOf(
  payment: { familyId: string | null; askedBy: string | null } | null,
): Promise<FamilyUser | "closed" | "other" | "signed_out"> {
  const family = await getFamily();
  if (family) return payment?.familyId === family.familyId ? family : "other";
  const { data } = await (await supabaseServer()).auth.getUser();
  if (!data.user) return "signed_out";
  // only a family's payment names who asked: a link's payment has none
  return payment?.familyId && payment.askedBy === data.user.id ? "closed" : "other";
}
