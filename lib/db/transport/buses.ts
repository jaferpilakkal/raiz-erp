// Buses as R5 and R6 show them (stage 3). Whose a bus is: `./scope`.
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { institutionsFor, type AuthUser } from "@/lib/authz";
import { db, type Db, type Tx } from "@/lib/db/client";
import { bus, busCrew, busCrewTurn, busInstitution, busRoute, institution } from "@/lib/db/schema";
import { seatCounts } from "./places";

export type CrewRole = "driver" | "supervisor";

export const allInstitutions = () =>
  db().select({ id: institution.id, name: institution.name }).from(institution).orderBy(asc(institution.name));

/** Who drove and supervised these buses: the running turn first, then the earlier ones, the latest first. */
export const turnsOf = (busIds: string[], q: Db | Tx = db()) =>
  q
    .select({
      busId: busCrewTurn.busId,
      turnId: busCrewTurn.id,
      role: busCrewTurn.role,
      fromDay: busCrewTurn.fromDay,
      untilDay: busCrewTurn.untilDay,
      crew: busCrew,
    })
    .from(busCrewTurn)
    .innerJoin(busCrew, eq(busCrew.id, busCrewTurn.crewId))
    .where(inArray(busCrewTurn.busId, busIds))
    .orderBy(sql`${busCrewTurn.untilDay} desc nulls first`, desc(busCrewTurn.fromDay));

/** The children seated now on each trip of a bus, both institutions together; the second only when it carries someone. */
const tripsOf = (busId: string, seated: Awaited<ReturnType<typeof seatCounts>>): number[] => {
  const [first, second] = [seated.trip(busId, 1), seated.trip(busId, 2)];
  return second ? [first, second] : [first];
};

/** R5: the buses one institution uses, each with its crew and that institution's routes on it. */
export async function busList(institutionId: string) {
  const rows = await db()
    .select({ id: bus.id, number: bus.number, plate: bus.plate, seats: bus.seats })
    .from(bus)
    .innerJoin(
      busInstitution,
      and(
        eq(busInstitution.busId, bus.id),
        eq(busInstitution.institutionId, institutionId),
        isNull(busInstitution.endedAt),
      ),
    )
    .where(isNull(bus.removedAt));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [turns, seated, routes] = await Promise.all([
    turnsOf(ids),
    seatCounts(ids),
    db()
      .select({ busId: busRoute.busId, name: busRoute.name })
      .from(busRoute)
      .where(and(inArray(busRoute.busId, ids), eq(busRoute.institutionId, institutionId), isNull(busRoute.removedAt)))
      .orderBy(asc(busRoute.trip), asc(busRoute.name)),
  ]);
  const running = (busId: string, role: CrewRole) =>
    turns.find((t) => t.busId === busId && t.role === role && !t.untilDay)?.crew.fullName ?? null;
  return rows
    .map((r) => ({
      ...r,
      driver: running(r.id, "driver"),
      supervisor: running(r.id, "supervisor"),
      routes: routes.filter((x) => x.busId === r.id).map((x) => x.name),
      students: tripsOf(r.id, seated),
    }))
    .sort((a, b) => a.number.localeCompare(b.number, "en", { numeric: true }));
}

/** R6: a live bus with who uses it and its turns; the caller has checked that it is theirs (`busInstitutionFor`). */
export async function busRecord(busId: string) {
  const [found] = await db()
    .select()
    .from(bus)
    .where(and(eq(bus.id, busId), isNull(bus.removedAt)));
  if (!found) return null;
  // the hash of the phone's code is for the server alone: the record goes on to the browser
  const { phoneCodeHash, ...row } = found;
  const [used, turns, seated] = await Promise.all([
    db()
      .select({ id: institution.id, name: institution.name, logoPath: institution.logoPath })
      .from(busInstitution)
      .innerJoin(institution, eq(institution.id, busInstitution.institutionId))
      .where(and(eq(busInstitution.busId, busId), isNull(busInstitution.endedAt)))
      .orderBy(asc(institution.name)),
    turnsOf([busId]),
    seatCounts([busId]),
  ]);
  const of = (role: CrewRole) => {
    const own = turns.filter((t) => t.role === role);
    return { now: own.find((t) => !t.untilDay) ?? null, earlier: own.filter((t) => t.untilDay) };
  };
  return {
    ...row,
    registered: phoneCodeHash !== null,
    institutions: used,
    students: tripsOf(busId, seated),
    driver: of("driver"),
    supervisor: of("supervisor"),
  };
}
export type BusRecord = NonNullable<Awaited<ReturnType<typeof busRecord>>>;

/** Whether this is a removed bus that was the user's: its page then goes back to the list, and says nothing to others. */
export async function removedBusOf(user: AuthUser, busId: string): Promise<boolean> {
  const own = institutionsFor(user, "transport.manage");
  const rows = await db()
    .select({ at: busInstitution.institutionId })
    .from(busInstitution)
    .innerJoin(bus, and(eq(bus.id, busInstitution.busId), isNotNull(bus.removedAt)))
    .where(and(eq(busInstitution.busId, busId), isNull(busInstitution.endedAt)));
  return rows.some((r) => own === null || own.includes(r.at));
}

/** The buses a driver or a supervisor is on now: a paper of theirs is for whoever may open one of those. */
export async function crewBuses(crewId: string): Promise<string[]> {
  const rows = await db()
    .select({ id: busCrewTurn.busId })
    .from(busCrewTurn)
    .where(and(eq(busCrewTurn.crewId, crewId), isNull(busCrewTurn.untilDay)));
  return rows.map((r) => r.id);
}

export const crewById = async (id: string) => (await db().select().from(busCrew).where(eq(busCrew.id, id)))[0] ?? null;
export const busById = async (id: string) => (await db().select().from(bus).where(eq(bus.id, id)))[0] ?? null;
