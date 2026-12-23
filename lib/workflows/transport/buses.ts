// Buses and their crew (R5, R6; tasks 1.4 and 1.5). Who may: `transport.manage` at an institution using the bus.
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { authorize, institutionsFor, type AuthUser } from "@/lib/authz";
import { stamp } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import { db, type Db, type Tx } from "@/lib/db/client";
import {
  bus,
  busCrew,
  busCrewTurn,
  busInstitution,
  busRoute,
  institution,
  staffEmployment,
  staffMember,
} from "@/lib/db/schema";
import { turnsOf, type CrewRole } from "@/lib/db/transport/buses";
import { placesOnBuses } from "@/lib/db/transport/places";
import { busInstitutions } from "@/lib/db/transport/scope";
import { formatDate } from "@/lib/format";
import type { AddBusInput, SaveBusInput, SaveCrewInput, TripTimesInput } from "@/lib/validators/transport";
import { done, fail, run, type BooksResult } from "@/lib/workflows/books/run";
import { onlyLeavers } from "./places";
import { savingFiles, STALE, storeFiles, type TransportFile } from "./files";

export const NOT_THERE = fail("not_found", "This bus is not available to you.");
const PLATE =
  "This plate is in Raiz already. Ask the coordinator of the other institution to add your institution to that bus.";

const may = (actor: AuthUser, institutionId: string) => authorize(actor, "transport.manage", { institutionId }).ok;

type Crew = typeof busCrew.$inferSelect;
type Bus = typeof bus.$inferSelect;

/** What each record showed behind the switch, as `circularStamp`. */
export const busStamp = (b: Omit<Bus, "phoneCodeHash">, institutionIds: string[]) =>
  stamp([b.number, b.plate, b.seats, [...institutionIds].sort(), b.mulkiyahPath, b.photo1Path, b.photo2Path]);
export const crewStamp = (turnId: string, c: Crew) =>
  stamp([turnId, c.fullName, c.mobile, c.licencePath, c.emiratesIdPath, c.photoPath]);
export const timesStamp = (b: Omit<Bus, "phoneCodeHash">) =>
  stamp([b.morningFrom, b.morningTo, b.afternoonFrom, b.afternoonTo]);

/** Refused when another live bus has this plate, spaces and capitals aside; one the actor uses is named. */
async function plateTaken(tx: Tx, actor: AuthUser, plate: string, self?: string) {
  const [other] = await tx
    .select({ id: bus.id, number: bus.number })
    .from(bus)
    .where(
      and(
        isNull(bus.removedAt),
        sql`upper(regexp_replace(${bus.plate}, '\\s', '', 'g')) = upper(regexp_replace(${plate}, '\\s', '', 'g'))`,
        self ? ne(bus.id, self) : undefined,
      ),
    );
  if (!other) return null;
  const mine = (await busInstitutions(other.id, tx)).some((id) => may(actor, id));
  return fail("plate_taken", mine ? `This plate is already on ${other.number}.` : PLATE);
}

/**
 * The school's own employee with this mobile, when there is exactly one now at an institution using the bus, or
 * another bus the person is on: their record is one for all of them.
 */
async function staffOf(tx: Tx, mobile: string, using: string[], crewId?: string | null) {
  const day = today();
  const others = crewId
    ? await tx
        .select({ id: busInstitution.institutionId })
        .from(busCrewTurn)
        .innerJoin(bus, and(eq(bus.id, busCrewTurn.busId), isNull(bus.removedAt)))
        .innerJoin(busInstitution, and(eq(busInstitution.busId, bus.id), isNull(busInstitution.endedAt)))
        .where(and(eq(busCrewTurn.crewId, crewId), isNull(busCrewTurn.untilDay)))
    : [];
  const institutionIds = [...using, ...others.map((o) => o.id)];
  const rows = await tx
    .selectDistinct({ id: staffMember.id })
    .from(staffMember)
    .innerJoin(staffEmployment, eq(staffEmployment.staffId, staffMember.id))
    .where(
      and(
        eq(staffMember.mobile, mobile),
        inArray(staffEmployment.institutionId, institutionIds),
        sql`${staffEmployment.joinedOn} <= ${day}`,
        sql`coalesce(${staffEmployment.lastDay}, ${day}::date) >= ${day}`,
      ),
    );
  return rows.length === 1 ? rows[0]!.id : null;
}

/**
 * A driver or supervisor who is on a bus of the actor's now: the same role, name (spaces and capitals aside) and
 * mobile. Never one who was there earlier: the other institution may keep them since, and their papers with them.
 */
async function known(actor: AuthUser, role: CrewRole, name: string, mobile: string, q: Db | Tx = db()) {
  const own = institutionsFor(actor, "transport.manage");
  const [found] = await q
    .select({ id: busCrew.id })
    .from(busCrew)
    .innerJoin(busCrewTurn, and(eq(busCrewTurn.crewId, busCrew.id), isNull(busCrewTurn.untilDay)))
    .innerJoin(bus, and(eq(bus.id, busCrewTurn.busId), isNull(bus.removedAt)))
    .innerJoin(busInstitution, and(eq(busInstitution.busId, bus.id), isNull(busInstitution.endedAt)))
    .where(
      and(
        eq(busCrew.role, role),
        eq(busCrew.mobile, mobile),
        sql`lower(regexp_replace(${busCrew.fullName}, '\\s', '', 'g')) = lower(regexp_replace(${name}, '\\s', '', 'g'))`,
        own === null ? undefined : inArray(busInstitution.institutionId, [...own]),
      ),
    )
    .orderBy(busCrew.id)
    .limit(1);
  return found?.id ?? null;
}

export async function addBus(actor: AuthUser, input: AddBusInput): Promise<BooksResult> {
  const { institutionIds, number, plate, seats } = input;
  // whoever keeps transport at one of them may add it for both (gap 12)
  if (!institutionIds.some((id) => may(actor, id))) return NOT_THERE;
  return run(
    actor.id,
    "transport",
    async (tx) => {
      const found = await tx.select({ id: institution.id }).from(institution).where(inArray(institution.id, institutionIds)); // prettier-ignore
      if (found.length !== institutionIds.length) return NOT_THERE;
      const taken = await plateTaken(tx, actor, plate);
      if (taken) return taken;
      const [{ id: busId }] = await tx
        .insert(bus)
        .values({ number, plate, seats, addedBy: actor.id })
        .returning({ id: bus.id });
      await tx.insert(busInstitution).values(institutionIds.map((institutionId) => ({ busId, institutionId })));
      for (const [role, fullName, mobile] of [
        ["driver", input.driverName, input.driverMobile],
        ["supervisor", input.supervisorName, input.supervisorMobile],
      ] as const) {
        let crewId = await known(actor, role, fullName, mobile, tx);
        const staffId = await staffOf(tx, mobile, institutionIds, crewId);
        if (crewId) await tx.update(busCrew).set({ staffId }).where(eq(busCrew.id, crewId));
        else
          [{ id: crewId }] = await tx
            .insert(busCrew)
            .values({ role, fullName, mobile, staffId })
            .returning({ id: busCrew.id });
        await tx.insert(busCrewTurn).values({ busId, crewId, role, fromDay: today() });
      }
      return done;
    },
    { bus_plate_live: PLATE },
  );
}

/** The bus, locked, with who uses it; null when it is gone or not the actor's. Every save of a bus starts here. */
export async function lockedBus(tx: Tx, actor: AuthUser, busId: string) {
  const [row] = await tx.select().from(bus).where(eq(bus.id, busId)).for("no key update");
  if (!row || row.removedAt) return null;
  const used = await busInstitutions(busId, tx);
  return used.some((id) => may(actor, id)) ? { row, used } : null;
}

/** Asked before a file is stored, so that a stranger stores nothing. */
const theirs = async (actor: AuthUser, busId: string) => (await busInstitutions(busId)).some((id) => may(actor, id));

export type BusFiles = Partial<Record<"mulkiyah" | "photo1" | "photo2", TransportFile | null>>;

/** The Bus record: number, plate, seats, who uses it, Mulkiyah and photos. */
export async function saveBus(actor: AuthUser, input: SaveBusInput, files: BusFiles = {}): Promise<BooksResult> {
  const { busId, number, plate, seats, institutionIds } = input;
  if (!(await theirs(actor, busId))) return NOT_THERE;
  const stored = await storeFiles(busId, files);
  if (!stored.ok) return stored;
  const { mulkiyah, photo1, photo2 } = stored.stored;
  return savingFiles(
    actor,
    stored.stored,
    async (tx) => {
      const b = await lockedBus(tx, actor, busId);
      if (!b) return NOT_THERE;
      if (input.seen !== busStamp(b.row, b.used)) return STALE;
      const taken = await plateTaken(tx, actor, plate, busId);
      if (taken) return taken;
      const off = b.used.filter((id) => !institutionIds.includes(id));
      if (off.length) {
        const [route] = await tx
          .select({ institution: institution.name })
          .from(busRoute)
          .innerJoin(institution, eq(institution.id, busRoute.institutionId))
          .where(and(eq(busRoute.busId, busId), inArray(busRoute.institutionId, off), isNull(busRoute.removedAt)))
          .limit(1);
        if (route)
          return fail(
            "has_route",
            `${route.institution} has a route on this bus. Remove that route or give it another bus first.`,
          );
        await tx
          .update(busInstitution)
          .set({ endedAt: new Date() })
          .where(and(eq(busInstitution.busId, busId), inArray(busInstitution.institutionId, off)));
      }
      const on = institutionIds.filter((id) => !b.used.includes(id));
      if (on.length)
        await tx
          .insert(busInstitution)
          .values(on.map((institutionId) => ({ busId, institutionId })))
          .onConflictDoUpdate({
            target: [busInstitution.busId, busInstitution.institutionId],
            set: { endedAt: null },
          });
      await tx
        .update(bus)
        .set({
          number,
          plate,
          seats,
          mulkiyahPath: mulkiyah?.path,
          mulkiyahName: mulkiyah?.fileName,
          photo1Path: photo1?.path,
          photo1Name: photo1?.fileName,
          photo2Path: photo2?.path,
          photo2Name: photo2?.fileName,
        })
        .where(eq(bus.id, busId));
      return done;
    },
    { bus_plate_live: PLATE },
  );
}

export type CrewFiles = Partial<Record<"licence" | "emiratesId" | "photo", TransportFile | null>>;

/** Driver or Supervisor (gap 8): the same person put right, or a new one from a day, with none of the old one's papers. */
export async function saveCrew(actor: AuthUser, input: SaveCrewInput, files: CrewFiles = {}): Promise<BooksResult> {
  const { busId, role, change, name, mobile } = input;
  if (!(await theirs(actor, busId))) return NOT_THERE;
  const running = (await turnsOf([busId])).find((t) => t.role === role && !t.untilDay);
  if (!running) return NOT_THERE;
  // a file's path holds its owner's id, so who the new one is comes first
  const found = change === "new" ? await known(actor, role, name, mobile) : null;
  const crewId = change === "correct" ? running.crew.id : (found ?? randomUUID());
  const own = role === "driver" ? { licence: files.licence, emiratesId: files.emiratesId } : { photo: files.photo };
  const stored = await storeFiles(crewId, own);
  if (!stored.ok) return stored;
  const { licence, emiratesId, photo } = stored.stored as CrewStored;
  const papers = {
    licencePath: licence?.path,
    licenceName: licence?.fileName,
    emiratesIdPath: emiratesId?.path,
    emiratesIdName: emiratesId?.fileName,
    photoPath: photo?.path,
    photoName: photo?.fileName,
  };
  return savingFiles(actor, stored.stored, async (tx) => {
    const b = await lockedBus(tx, actor, busId);
    if (!b) return NOT_THERE;
    // the record is one for every bus the person is on, so the bus's lock alone does not hold it
    await tx.select({ id: busCrew.id }).from(busCrew).where(eq(busCrew.id, running.crew.id)).for("no key update");
    const now = (await turnsOf([busId], tx)).find((t) => t.role === role && !t.untilDay);
    if (!now || input.seen !== crewStamp(now.turnId, now.crew)) return STALE;
    const staffId = await staffOf(tx, mobile, b.used, crewId);
    if (change === "correct") {
      const twin = await known(actor, role, name, mobile, tx);
      if (twin && twin !== crewId)
        return fail("known", `${name} is on another bus already. Choose "A new ${role}" to put them on this one too.`);
      await tx
        .update(busCrew)
        .set({ fullName: name, mobile, staffId, ...papers })
        .where(eq(busCrew.id, crewId));
      return done;
    }
    const from = input.from!;
    if (found === now.crew.id) return fail("same_person", `That is the ${role} now. Choose "Correct the details".`);
    if (from > today()) return fail("future_day", "Choose today or an earlier day.");
    if (from <= now.fromDay)
      return fail(
        "too_early",
        `${now.crew.fullName} is the ${role} from ${formatDate(now.fromDay)}. A new ${role} can start the day after that.`,
      );
    if (found)
      await tx
        .update(busCrew)
        .set({ staffId, ...papers })
        .where(eq(busCrew.id, found));
    else await tx.insert(busCrew).values({ id: crewId, role, fullName: name, mobile, staffId, ...papers });
    await tx
      .update(busCrewTurn)
      .set({ untilDay: sql`${from}::date - 1` })
      .where(eq(busCrewTurn.id, now.turnId));
    await tx.insert(busCrewTurn).values({ busId, crewId, role, fromDay: from });
    return done;
  });
}
type CrewStored = Partial<Record<"licence" | "emiratesId" | "photo", { path: string; fileName: string }>>;

export async function saveTripTimes(actor: AuthUser, input: TripTimesInput): Promise<BooksResult> {
  const { busId, morningFrom = null, morningTo = null, afternoonFrom = null, afternoonTo = null } = input;
  return run(actor.id, "transport", async (tx) => {
    const b = await lockedBus(tx, actor, busId);
    if (!b) return NOT_THERE;
    if (input.seen !== timesStamp(b.row)) return STALE;
    await tx.update(bus).set({ morningFrom, morningTo, afternoonFrom, afternoonTo }).where(eq(bus.id, busId));
    return done;
  });
}

/** Removed, never deleted, with the empty routes of the actor's institutions (gap 13). */
export async function removeBus(actor: AuthUser, busId: string): Promise<BooksResult> {
  return run(actor.id, "transport", async (tx) => {
    const b = await lockedBus(tx, actor, busId);
    if (!b) return NOT_THERE;
    const routes = await tx
      .select({ id: busRoute.id, institutionId: busRoute.institutionId, institution: institution.name })
      .from(busRoute)
      .innerJoin(institution, eq(institution.id, busRoute.institutionId))
      .where(and(eq(busRoute.busId, busId), isNull(busRoute.removedAt)));
    const other = routes.find((r) => !may(actor, r.institutionId));
    if (other)
      return fail(
        "other_route",
        `${other.institution} has a route on this bus. Its coordinator removes that route first.`,
      );
    const riders = (await placesOnBuses([busId], tx)).filter((p) => p.lastDay >= today());
    if (riders.length)
      return (
        (await onlyLeavers(tx, riders, "the bus")) ??
        fail("has_students", "This bus has students. Move them to another bus first.")
      );
    const gone = { removedAt: new Date(), removedBy: actor.id };
    if (routes.length)
      await tx
        .update(busRoute)
        .set(gone)
        .where(
          inArray(
            busRoute.id,
            routes.map((r) => r.id),
          ),
        );
    await tx.update(bus).set(gone).where(eq(bus.id, busId));
    return done;
  });
}
