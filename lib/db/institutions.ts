import { cache } from "react";
import { inArray } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import type { ToneOf } from "@/lib/institutions";
import { db } from "./client";
import { institution } from "./schema";

/** The colours, as Masters keeps them, of the institutions a person has a role in; read once for a page. */
export const institutionTones = cache(async (user: AuthUser): Promise<ToneOf> => {
  const rows = await db()
    .select({ name: institution.name, tone: institution.tone })
    .from(institution)
    .where(user.superAdmin ? undefined : inArray(institution.id, [...user.institutionIds]));
  return Object.fromEntries(rows.map((i) => [i.name, i.tone]));
});
