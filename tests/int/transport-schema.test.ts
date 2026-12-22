import "./setup";
import { eq, inArray, ne, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { area, bus, busCrew, busCrewTurn, busInstitution, busRoute, busRouteArea, enrolment } from "@/lib/db/schema";
import { cleanBooks, testBooks, type TestBooks } from "./books";
import { broken, OFFICER } from "./forms";

// Stage 3 task 1.3: what the database itself keeps of a bus, its crew and its routes (A13, B7; decisions 4, 6 and 11).

let a: TestBooks;
let b: TestBooks;
let areaA: string;
let areaB: string;
let busId: string; // used by a
let driver: string;
let other: string; // another driver
let routeId: string;
const plate = `TS ${Date.now() % 1e7}`;

const addBus = async (over: Partial<typeof bus.$inferInsert> = {}) =>
  (
    await db()
      .insert(bus)
      .values({ number: "Bus 9", plate: crypto.randomUUID(), seats: 22, addedBy: OFFICER, ...over })
      .returning({ id: bus.id })
  )[0]!.id;
const addRoute = (over: Partial<typeof busRoute.$inferInsert> = {}) =>
  db()
    .insert(busRoute)
    .values({ institutionId: a.id, busId, name: crypto.randomUUID(), addedBy: OFFICER, ...over })
    .returning({ id: busRoute.id });
const crew = async (role: "driver" | "supervisor") =>
  (
    await db()
      .insert(busCrew)
      .values({ role, fullName: "Salim Example", mobile: "+971500000207" })
      .returning({ id: busCrew.id })
  )[0]!.id;

beforeAll(async () => {
  [a, b] = [await testBooks("TSA", null), await testBooks("TSB", null)];
  const areaOf = async (at: string) =>
    (await db().select({ id: area.id }).from(area).where(eq(area.institutionId, at)))[0]!.id;
  [areaA, areaB] = [await areaOf(a.id), await areaOf(b.id)];
  busId = await addBus({ plate });
  await db().insert(busInstitution).values({ busId, institutionId: a.id });
  [{ id: routeId }] = (await addRoute()) as [{ id: string }];
  await db().insert(busRouteArea).values({ routeId, institutionId: a.id, areaId: areaA });
  [driver, other] = [await crew("driver"), await crew("driver")];
  await db().insert(busCrewTurn).values({ busId, crewId: driver, role: "driver", fromDay: "2027-04-01" });
});

afterAll(async () => {
  const at = [a?.id, b?.id].filter((id) => id !== undefined);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // never deleted
    const mine = tx
      .select({ id: busInstitution.busId })
      .from(busInstitution)
      .where(inArray(busInstitution.institutionId, at));
    const ids = (await mine).map((r) => r.id);
    await tx.delete(busRouteArea).where(inArray(busRouteArea.institutionId, at));
    await tx.delete(busRoute).where(inArray(busRoute.institutionId, at));
    if (ids.length) {
      await tx.delete(busCrewTurn).where(inArray(busCrewTurn.busId, ids));
      await tx.delete(busInstitution).where(inArray(busInstitution.busId, ids));
      await tx.delete(bus).where(inArray(bus.id, ids));
    }
    if (driver) await tx.delete(busCrew).where(inArray(busCrew.id, [driver, other]));
  });
  await cleanBooks(at);
});

describe("an enrolment's area", () => {
  it("is one of its own institution's: the other's is refused", async () => {
    const [e] = await db()
      .select({ id: enrolment.id, institutionId: enrolment.institutionId })
      .from(enrolment)
      .limit(1);
    const [theirs] = await db().select({ id: area.id }).from(area).where(ne(area.institutionId, e!.institutionId));
    const move = db().update(enrolment).set({ areaId: theirs!.id }).where(eq(enrolment.id, e!.id));
    expect(await broken(move)).toBe("enrolment_area_fk");
  });
});

describe("routes", () => {
  it("refuses a bus the institution does not use, and an area of the other institution", async () => {
    expect(await broken(addRoute({ institutionId: b.id }))).toBe("bus_route_bus_fk");
    const theirs = db().insert(busRouteArea).values({ routeId, institutionId: a.id, areaId: areaB });
    expect(await broken(theirs)).toBe("bus_route_area_area_fk");
    const asTheirs = db().insert(busRouteArea).values({ routeId, institutionId: b.id, areaId: areaB });
    expect(await broken(asTheirs)).toBe("bus_route_area_route_fk");
  });

  it("has a first and a second trip and no third", async () => {
    expect(await broken(addRoute({ trip: 3 }))).toBe("bus_route_trip");
  });

  it("is not removed without who removed it, and neither is a bus", async () => {
    const route = db().update(busRoute).set({ removedAt: new Date() }).where(eq(busRoute.id, routeId));
    expect(await broken(route)).toBe("bus_route_removed");
    const gone = db().update(bus).set({ removedAt: new Date() }).where(eq(bus.id, busId));
    expect(await broken(gone)).toBe("bus_removed");
  });
});

describe("a bus and its crew", () => {
  it("has one driver a day", async () => {
    const second = db().insert(busCrewTurn).values({ busId, crewId: other, role: "driver", fromDay: "2027-05-01" });
    expect(await broken(second)).toBe("bus_crew_turn_one");
  });

  it("is entered once, spaces and capitals aside", async () => {
    expect(await broken(addBus({ plate: ` ${plate.toLowerCase().replace(" ", "")}` }))).toBe("bus_plate_live");
  });

  it("keeps a file under its own record's id", async () => {
    const elsewhere = `${crypto.randomUUID()}/${crypto.randomUUID()}.pdf`;
    const mulkiyah = db().update(bus).set({ mulkiyahPath: elsewhere, mulkiyahName: "m.pdf" }).where(eq(bus.id, busId));
    expect(await broken(mulkiyah)).toBe("bus_mulkiyah");
    const licence = db()
      .update(busCrew)
      .set({ licencePath: elsewhere, licenceName: "l.pdf" })
      .where(eq(busCrew.id, driver));
    expect(await broken(licence)).toBe("bus_crew_licence");
  });
});

const TABLES = ["bus", "bus_institution", "bus_crew", "bus_crew_turn", "bus_route", "bus_route_area"];

describe("the six tables", () => {
  // a route's areas come and go; everything else is removed, ended or corrected
  it.each(TABLES.slice(0, 5))("%s refuses a delete", async (table) => {
    await expect(db().execute(sql`delete from ${sql.identifier(table)}`)).rejects.toThrow();
  });

  it.each(TABLES)("%s gives anon and authenticated no right, with row level security on", async (table) => {
    const [r] = await db().execute<{ any: boolean; rls: boolean }>(sql`select
      has_table_privilege('anon', ${`public.${table}`}, 'select, insert, update, delete, truncate')
        or has_table_privilege('authenticated', ${`public.${table}`}, 'select, insert, update, delete, truncate') as any,
      (select relrowsecurity from pg_class where oid = ${`public.${table}`}::regclass) as rls`);
    expect(r).toEqual({ any: false, rls: true });
  });
});
