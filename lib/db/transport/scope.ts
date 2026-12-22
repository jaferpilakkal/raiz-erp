// Whose a bus and a route are (stage 3): a bus may be used by both institutions (A13), a route belongs to one.
import { and, asc, eq, isNull } from "drizzle-orm";
import { institutionsFor, type AuthUser } from "@/lib/authz";
import { db, type Db, type Tx } from "@/lib/db/client";
import { bus, busInstitution, busRoute } from "@/lib/db/schema";

/** The institutions that use a bus now; none for a removed or an unknown one. */
export async function busInstitutions(busId: string, q: Db | Tx = db()): Promise<string[]> {
  const rows = await q
    .select({ id: busInstitution.institutionId })
    .from(busInstitution)
    .innerJoin(bus, and(eq(bus.id, busInstitution.busId), isNull(bus.removedAt)))
    .where(and(eq(busInstitution.busId, busId), isNull(busInstitution.endedAt)))
    .orderBy(asc(busInstitution.institutionId));
  return rows.map((r) => r.id);
}

/** An institution that uses the bus and where the user keeps transport: what makes it theirs to change. Else null. */
export async function busInstitutionFor(user: AuthUser, busId: string, q: Db | Tx = db()): Promise<string | null> {
  const own = institutionsFor(user, "transport.manage");
  return (await busInstitutions(busId, q)).find((id) => own === null || own.includes(id)) ?? null;
}

/** The institution of a route that is not removed. */
export async function routeInstitution(routeId: string, q: Db | Tx = db()): Promise<string | null> {
  const [r] = await q
    .select({ id: busRoute.institutionId })
    .from(busRoute)
    .where(and(eq(busRoute.id, routeId), isNull(busRoute.removedAt)));
  return r?.id ?? null;
}
