import "./setup";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { area, bus, busInstitution, busRoute, busRouteArea } from "@/lib/db/schema";
import { fullTripsFor, routeChoices, routeList } from "@/lib/db/transport/routes";
import { studentTransport } from "@/lib/db/transport/student";
import { placeStamp, placeStudent, savePlace } from "@/lib/workflows/transport/places";
import { routeStamp } from "@/lib/workflows/transport/routes";
import { cleanBooks, testBooks, type TestBooks } from "./books";
import { code, OFFICER } from "./forms";
import { addBus as newBus, addRoute as newRoute, cleanRiders, notesOf, rider, untouched } from "./riders";
import { authUserFor, rolesFor } from "./users";

// Stage 3 task 1.6 (R7). The session is stubbed; the actions, the workflow and the database are real.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { addRouteAction, saveRouteAction, removeRouteAction } = await import("@/lib/actions/bus-routes");
const { unlockAction } = await import("@/lib/actions/unlock");

let a: TestBooks;
let b: TestBooks;
let busId: string; // a uses it
let second: string; // a uses it
let shared: string; // a no longer does
let gone: string; // removed
let theirs: string; // b's alone
let baniyas: string;
let wathba: string;
let closed: string; // an area a no longer uses
let other: string; // b's area

const addBus = async (at: string[], over: Partial<typeof bus.$inferInsert> = {}) => {
  const [made] = await db()
    .insert(bus)
    .values({ number: "Bus 1", plate: crypto.randomUUID(), seats: 22, addedBy: OFFICER, ...over })
    .returning({ id: bus.id });
  await db()
    .insert(busInstitution)
    .values(at.map((institutionId) => ({ busId: made!.id, institutionId })));
  return made!.id;
};
const addArea = async (institutionId: string, name: string, isActive = true) =>
  (await db().insert(area).values({ institutionId, name, isActive }).returning({ id: area.id }))[0]!.id;

beforeAll(async () => {
  [a, b] = [await testBooks("TRA", null), await testBooks("TRB", null)];
  [{ id: baniyas }] = await db().select({ id: area.id }).from(area).where(eq(area.institutionId, a.id));
  [{ id: other }] = await db().select({ id: area.id }).from(area).where(eq(area.institutionId, b.id));
  wathba = await addArea(a.id, "Al Wathba");
  closed = await addArea(a.id, "Mussafah", false);
  busId = await addBus([a.id]);
  second = await addBus([a.id], { number: "Bus 2" });
  shared = await addBus([a.id, b.id], { number: "Bus 3" });
  await db()
    .update(busInstitution)
    .set({ endedAt: new Date() })
    .where(and(eq(busInstitution.busId, shared), eq(busInstitution.institutionId, a.id)));
  gone = await addBus([a.id], { number: "Bus 4", removedAt: new Date(), removedBy: OFFICER });
  theirs = await addBus([b.id], { number: "Bus 5" });
});

afterAll(async () => {
  const at = [a?.id, b?.id].filter((id) => id !== undefined);
  const buses = [busId, second, shared, gone, theirs].filter((id) => id !== undefined);
  await cleanRiders(at);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // never deleted
    await tx.delete(busRouteArea).where(inArray(busRouteArea.institutionId, at));
    await tx.delete(busRoute).where(inArray(busRoute.institutionId, at));
    await tx.delete(busInstitution).where(inArray(busInstitution.busId, buses));
    await tx.delete(bus).where(inArray(bus.id, buses));
    await tx.delete(area).where(inArray(area.institutionId, at));
  });
  await cleanBooks(at);
});

const signIn = (role: Role, at: string) => {
  session.user = { id: OFFICER, ...rolesFor(role, [at]), isActive: true, institutionIds: [at], fullName: "Test", email: null, employmentId: null } satisfies SessionUser; // prettier-ignore
};
const asCoordinator = (at = a.id) => signIn("transport_coordinator", at);

type Over = { name?: string; busId?: string; trip?: string; areaIds?: string[]; seen?: string; reason?: string };
const form = ({ areaIds = [baniyas], ...over }: Over) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ name: "Baniyas", busId, trip: "1", ...over })) f.set(k, v);
  for (const id of areaIds) f.append("areaIds", id);
  return f;
};
const add = async (over: Over = {}, at = a.id) =>
  code(await addRouteAction(at, undefined, form({ name: crypto.randomUUID(), ...over })));
async function added(over: Over = {}) {
  const name = over.name ?? crypto.randomUUID();
  expect(await add({ ...over, name })).toBe("ok");
  return (await routeList(a.id)).find((r) => r.name === name)!;
}
const record = async (id: string) => (await routeList(a.id)).find((r) => r.id === id);
const save = async (id: string, over: Over = {}) => {
  const r = (await record(id))!;
  const now = { name: r.name, busId: r.busId, trip: String(r.trip), areaIds: r.areas.map((x) => x.id) };
  return code(await saveRouteAction(id, form({ ...now, seen: routeStamp(r, now.areaIds), ...over })));
};

describe("adding a route", () => {
  it("lists it with its bus, its areas and its trip", async () => {
    asCoordinator();
    expect(await add({ name: "  Al Wathba  ", areaIds: [wathba, baniyas], trip: "2" })).toBe("ok");
    const made = (await routeList(a.id)).find((x) => x.name === "Al Wathba")!; // the name is trimmed
    expect(made).toMatchObject({ busNumber: "Bus 1", trip: 2 });
    expect(made.areas.map((x) => x.name)).toEqual(["Al Wathba", "Baniyas"]);
  });

  it("offers the institution's own buses in use and active areas", async () => {
    const { buses, areas } = await routeChoices(a.id);
    expect(buses.map((x) => x.id)).toEqual([busId, second]);
    expect(areas.map((x) => x.name)).toEqual(["Al Wathba", "Baniyas"]);
  });

  it("refuses no name, no area, a third trip and a name already there", async () => {
    asCoordinator();
    expect(await add({ name: "  " })).toBe("invalid");
    expect(await add({ areaIds: [] })).toBe("invalid");
    expect(await add({ trip: "3" })).toBe("invalid");
    await added({ name: "Shamkha" });
    expect(await add({ name: "shamkha" })).toBe("bus_route_name_live");
  });

  it("refuses a bus the institution does not use and an area that is not its own to use", async () => {
    asCoordinator();
    for (const id of [shared, gone, theirs]) expect(await add({ busId: id })).toBe("no_bus");
    for (const id of [other, closed]) expect(await add({ areaIds: [baniyas, id] })).toBe("no_area");
  });

  it("is for transport.manage at that institution alone", async () => {
    asCoordinator(b.id);
    expect(await add()).toBe("not_found");
    signIn("admission_officer", a.id);
    expect(await add()).toBe("not_found");
    signIn("institution_admin", a.id);
    expect(await add()).toBe("ok");
  });
});

describe("a route behind the switch", () => {
  it("takes a new name, bus, areas and trip", async () => {
    asCoordinator();
    const r = await added();
    expect(await save(r.id, { name: "Riyad City", busId: second, areaIds: [wathba], trip: "2" })).toBe("ok");
    expect(await record(r.id)).toMatchObject({
      name: "Riyad City",
      busId: second,
      trip: 2,
      areas: [{ id: wathba, name: "Al Wathba" }],
    });
  });

  it("refuses a form somebody else has saved over", async () => {
    asCoordinator();
    const r = await added();
    const seen = routeStamp(r, r.areas.map((x) => x.id)); // prettier-ignore
    expect(await save(r.id, { trip: "2" })).toBe("ok");
    expect(await save(r.id, { seen })).toBe("stale");
  });

  it("keeps an area it has that is no longer used, and takes on no new one", async () => {
    asCoordinator();
    const r = await added();
    await db().insert(busRouteArea).values({ routeId: r.id, institutionId: a.id, areaId: closed });
    expect(await save(r.id, { trip: "2" })).toBe("ok");
    expect((await record(r.id))!.areas.map((x) => x.id)).toContain(closed);
    expect(await save(r.id, { areaIds: [baniyas, other] })).toBe("no_area");
    expect(await save(r.id, { areaIds: [] })).toBe("invalid");
  });

  it("unlocks and saves for its own institution alone", async () => {
    asCoordinator();
    const r = await added();
    expect((await unlockAction("bus_route", "route", r.id)).ok).toBe(true);
    asCoordinator(b.id);
    expect((await unlockAction("bus_route", "route", r.id)).ok).toBe(false);
    expect(await save(r.id, { trip: "2" })).toBe("not_found");
    expect(code(await removeRouteAction(r.id))).toBe("not_found");
  });
});

describe("removing a route", () => {
  it("keeps the row, frees the name and ends the record", async () => {
    asCoordinator();
    const r = await added({ name: "Al Falah" });
    expect(code(await removeRouteAction(r.id))).toBe("ok");
    expect(await record(r.id)).toBeUndefined();
    const [row] = await db().select().from(busRoute).where(eq(busRoute.id, r.id));
    expect(row!.removedBy).toBe(OFFICER);
    expect(code(await removeRouteAction(r.id))).toBe("not_found");
    expect((await unlockAction("bus_route", "route", r.id)).ok).toBe(false);
    await added({ name: "Al Falah" });
  });
});

// Task 3.5. The clock stands at 10 May 2027.
describe("a route that has children", () => {
  beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-05-10T08:00:00Z") }));
  afterAll(() => void vi.useRealTimers());

  const keeper = () => authUserFor(OFFICER, "transport_coordinator", a.id);
  const put = async (routeId: string, at = baniyas, ticks?: number) => {
    const id = await rider(a.id, at, { ticks });
    expect(code(await placeStudent(keeper(), { enrolmentId: id, routeId, reason: "test" }))).toBe("ok");
    return id;
  };
  const placeOf = async (id: string) => (await studentTransport(id))!.place!;
  const numbers = (ids: string[]) => Promise.all(ids.map(async (id) => (await placeOf(id)).number));
  const change = async (id: string, to: { routeId?: string | null; number?: number }) => {
    const now = await placeOf(id);
    const input = { enrolmentId: id, routeId: now.routeId, seen: placeStamp(now, now.number), ...to };
    expect(code(await savePlace(keeper(), input))).toBe("ok");
  };
  /** A bus of its own and a route on it, with a name to find it by. */
  const line = async (seats = 22, number = "Bus 6", areas = [baniyas]) => {
    const on = await newBus([a.id], { seats, number });
    const name = `Route ${crypto.randomUUID().slice(0, 8)}`;
    return { on, name, routeId: await newRoute(a.id, on, areas, { name }) };
  };

  it("takes them along to another bus, to the end of its order in their own order, without moving a fee", async () => {
    asCoordinator();
    const from = await line();
    const to = await line(22, "Bus 8");
    const ids = [await put(from.routeId), await put(from.routeId), await put(from.routeId)];
    await change(ids[2]!, { number: 1 });
    const there = await put(to.routeId);
    const before = await untouched(ids);
    expect(await save(from.routeId, { busId: to.on })).toBe("ok");
    expect(await numbers([there, ...ids])).toEqual([1, 3, 4, 2]);
    for (const id of ids) {
      expect(await placeOf(id)).toMatchObject({ busId: to.on, routeId: from.routeId });
      expect((await notesOf(id)).at(-1)).toEqual({ summary: `The ${from.name} route moved to Bus 8`, reason: null });
    }
    expect(await notesOf(there)).toHaveLength(1);
    expect(await untouched(ids)).toEqual(before);
  });

  it("takes them to the other trip and back, and says which", async () => {
    asCoordinator();
    const { routeId, on, name } = await line();
    const stays = await put(await newRoute(a.id, on, [baniyas], { trip: 2 }));
    const id = await put(routeId);
    expect(await save(routeId, { trip: "2" })).toBe("ok");
    expect(await numbers([stays, id])).toEqual([1, 2]);
    expect((await notesOf(id)).at(-1)!.summary).toBe(`The ${name} route moved to Bus 6, second trip`);
    expect(await save(routeId, { trip: "1" })).toBe("ok");
    expect((await notesOf(id)).at(-1)!.summary).toBe(`The ${name} route moved to Bus 6, first trip`);
    // a new name alone moves nobody
    expect(await save(routeId, { name: `${name} again` })).toBe("ok");
    expect(await notesOf(id)).toHaveLength(3);
  });

  it("asks for a reason when the trip it goes to would be full", async () => {
    asCoordinator();
    const from = await line();
    const to = await line(1, "Bus 8");
    const id = await put(from.routeId);
    await put(to.routeId);
    expect(await save(from.routeId, { busId: to.on })).toBe("full");
    expect(await record(from.routeId)).toMatchObject({ busId: from.on });
    expect(await placeOf(id)).toMatchObject({ busId: from.on, number: 1 });
    expect(await save(from.routeId, { busId: to.on, reason: "For this week" })).toBe("ok");
    expect((await notesOf(id)).at(-1)!.reason).toBe("For this week");
  });

  it("says ahead which trips its children would overfill", async () => {
    const from = await line();
    const to = await line(1);
    const route = { id: from.routeId, busId: from.on, trip: 1 };
    expect(await fullTripsFor(route, [from.on, to.on])).toEqual([]); // nobody rides
    await put(from.routeId);
    expect(await fullTripsFor(route, [from.on, to.on])).toEqual([]); // one seat, one child
    await put(to.routeId);
    expect(await fullTripsFor(route, [from.on, to.on])).toEqual([`${to.on}:1`]);
  });

  it("counts on each route those with a seat now", async () => {
    const { routeId } = await line();
    const empty = await line();
    await put(routeId);
    await put(routeId);
    await put(routeId, baniyas, 0b1111 << 5); // starts in September
    expect(await record(routeId)).toMatchObject({ students: 2 });
    expect(await record(empty.routeId)).toMatchObject({ students: 0 });
  });

  it("keeps an area a child rides from, and the route, until the child is off it", async () => {
    asCoordinator();
    const { routeId } = await line(22, "Bus 6", [baniyas, wathba]);
    // a place that begins in September holds them as well
    const id = await put(routeId, baniyas, 0b1111 << 5);
    expect(await save(routeId, { areaIds: [wathba] })).toBe("area_in_use");
    expect(await saveRouteAction(routeId, form({ name: "x", busId: (await record(routeId))!.busId, areaIds: [wathba], seen: routeStamp((await record(routeId))!, [baniyas, wathba]) }))).toMatchObject({ error: { message: "A student from Baniyas rides on this route. Move them to another route first." } }); // prettier-ignore
    expect(code(await removeRouteAction(routeId))).toBe("has_students");
    expect(await save(routeId, { areaIds: [baniyas] })).toBe("ok"); // nobody is from the other
    await change(id, { routeId: null });
    expect(await save(routeId, { areaIds: [wathba] })).toBe("ok");
    expect(code(await removeRouteAction(routeId))).toBe("ok");
  });
});
