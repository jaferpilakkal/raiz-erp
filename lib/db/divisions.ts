import { eq } from "drizzle-orm";
import { db } from "./client";
import { division } from "./schema";

/** The institution a division belongs to: what every division action authorizes against. Null when unknown. */
export const divisionInstitution = async (id: string) =>
  (await db().select({ i: division.institutionId }).from(division).where(eq(division.id, id)))[0]?.i ?? null;
