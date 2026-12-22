// Where the buses are (R6, R10). Whose a bus is: `./scope`.
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { bus, busInstitution, busPosition, institution } from "@/lib/db/schema";
import { turnsOf } from "./buses";

/** The bus whose phone has the code of this hash; a removed bus has none. */
export async function busOfCode(hash: string): Promise<string | null> {
  const [found] = await db()
    .select({ id: bus.id })
    .from(bus)
    .where(and(eq(bus.phoneCodeHash, hash), isNull(bus.removedAt)));
  return found?.id ?? null;
}

/** The latest position by the phone's own time, however late it arrived. */
export async function lastPosition(busId: string) {
  const [row] = await db()
    .select({ at: busPosition.at, lat: busPosition.lat, lng: busPosition.lng })
    .from(busPosition)
    .where(eq(busPosition.busId, busId))
    .orderBy(desc(busPosition.at))
    .limit(1);
  return row ?? null;
}

/**
 * R10: every bus this institution uses, with its driver and last position, and where the school is. The caller has
 * checked that the institution is theirs.
 */
export async function liveMap(institutionId: string) {
  const [buses, [school]] = await Promise.all([
    db()
      .select({
        id: bus.id,
        number: bus.number,
        phoneCodeHash: bus.phoneCodeHash,
        morningFrom: bus.morningFrom,
        morningTo: bus.morningTo,
        afternoonFrom: bus.afternoonFrom,
        afternoonTo: bus.afternoonTo,
      })
      .from(bus)
      .innerJoin(
        busInstitution,
        and(
          eq(busInstitution.busId, bus.id),
          eq(busInstitution.institutionId, institutionId),
          isNull(busInstitution.endedAt),
        ),
      )
      .where(isNull(bus.removedAt)),
    db().select({ lat: institution.mapLat, lng: institution.mapLng }).from(institution).where(eq(institution.id, institutionId)), // prettier-ignore
  ]);
  const ids = buses.map((b) => b.id);
  const [turns, last] = await Promise.all([
    ids.length ? turnsOf(ids) : [],
    Promise.all(ids.map(lastPosition)), // one indexed row each: a school has a handful of buses
  ]);
  return {
    school: school?.lat != null && school.lng != null ? { lat: school.lat, lng: school.lng } : null,
    buses: buses
      .map(({ phoneCodeHash, ...b }, i) => ({
        ...b,
        registered: phoneCodeHash !== null,
        driver: turns.find((t) => t.busId === b.id && t.role === "driver" && !t.untilDay)?.crew.fullName ?? null,
        last: last[i] ?? null,
      }))
      .sort((a, b) => a.number.localeCompare(b.number, "en", { numeric: true })),
  };
}
