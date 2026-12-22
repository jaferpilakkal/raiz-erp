import "./setup";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { area, bus, busInstitution, busRoute, busRouteArea } from "@/lib/db/schema";
import { routeChoices, routeList } from "@/lib/db/transport/routes";
import { routeStamp } from "@/lib/workflows/transport/routes";
import { cleanBooks, testBooks, type TestBooks } from "./books";
import { code, OFFICER } from "./forms";
import { rolesFor } from "./users";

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

type Over = { name?: string; busId?: string; trip?: string; areaIds?: string[]; seen?: string };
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
