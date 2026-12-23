import "./setup";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { area, bus, busInstitution, busPlace, busRoute, busRouteArea, enrolment, transportNote, unlockEvent } from "@/lib/db/schema"; // prettier-ignore
import { busLine } from "@/lib/db/transport/places";
import { studentTransport } from "@/lib/db/transport/student";
import { withActor } from "@/lib/db/with-actor";
import { approveApplication } from "@/lib/workflows/approve";
import { placeStamp } from "@/lib/workflows/transport/places";
import { cleanBooks, pupil, SUPER, testBooks, type TestBooks } from "./books";
import { areaId, broken, code, fixtures, OFFICER, RLC } from "./forms";
import { addBus, addRoute, cleanRiders, notesOf, placeRows, rider, untouched, withdrawn } from "./riders";
import { rolesFor } from "./users";

// Stage 3 tasks 3.1, 3.3 and 3.4: a child's place, its days and seats, Place and the record behind the switch. The
// session is stubbed; the actions, the workflows and the database are real. The clock stands at 10 May 2027.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { placeAction, savePlaceAction } = await import("@/lib/actions/bus-places");
const { unlockAction } = await import("@/lib/actions/unlock");

const on = (day: string) => vi.setSystemTime(new Date(`${day}T08:00:00Z`));
const TODAY = "2027-05-10";
const f = fixtures("Bus");
let a: TestBooks;
let b: TestBooks;
let areaA: string;
let areaB: string;
let uncovered: string; // a's second area
/** Raiz Learning Centre's bus and route of the one child who came through the form. */
let realBus: string;
let realRoute: string;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T08:00:00Z`) });
  [a, b] = [await testBooks("TPA", null), await testBooks("TPB", null)];
  const areaOf = async (at: string) => (await db().select({ id: area.id }).from(area).where(eq(area.institutionId, at)))[0]!.id; // prettier-ignore
  [areaA, areaB] = [await areaOf(a.id), await areaOf(b.id)];
  [{ id: uncovered }] = await db().insert(area).values({ institutionId: a.id, name: "Al Wathba" }).returning({ id: area.id }); // prettier-ignore
});
afterAll(async () => {
  vi.useRealTimers();
  await cleanRiders([a?.id, b?.id].filter((id) => id !== undefined));
  if (f.forms.length) {
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      const own = tx.select({ id: enrolment.id }).from(enrolment).where(inArray(enrolment.applicationId, f.forms));
      await tx.delete(busPlace).where(inArray(busPlace.enrolmentId, own));
      await tx.delete(transportNote).where(inArray(transportNote.enrolmentId, own));
      if (realRoute) {
        await tx.delete(busRouteArea).where(eq(busRouteArea.routeId, realRoute));
        await tx.delete(busRoute).where(eq(busRoute.id, realRoute));
      }
      if (realBus) {
        await tx.delete(busInstitution).where(eq(busInstitution.busId, realBus));
        await tx.delete(bus).where(eq(bus.id, realBus));
      }
    });
    await f.cleanup();
  }
  if (a && b) await cleanBooks([a.id, b.id]);
});

const signIn = (role: Role, at: string) => {
  session.user = { id: OFFICER, ...rolesFor(role, [at]), isActive: true, institutionIds: [at], fullName: "Test", email: null, employmentId: null } satisfies SessionUser; // prettier-ignore
};
const asCoordinator = (at = a.id) => signIn("transport_coordinator", at);

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};
const place = async (id: string, routeId: string, reason = "") =>
  code(await placeAction(id, undefined, form({ routeId, reason })));
const placeOf = async (id: string) => (await studentTransport(id))!.place;
const numberOf = async (id: string) => (await placeOf(id))?.number;
/** Behind the switch, with `seen` of what the page shows now unless given. */
async function save(id: string, over: { routeId?: string; number?: string; reason?: string; seen?: string } = {}) {
  const now = (await placeOf(id))!;
  const fields = { routeId: now.routeId, number: "", reason: "", seen: placeStamp(now, now.number), ...over };
  return code(await savePlaceAction(id, form(fields)));
}
/** A bus of a with one route covering a's first area. */
async function line(seats = 22, trip = 1) {
  const busId = await addBus([a.id], { seats });
  return { busId, routeId: await addRoute(a.id, busId, [areaA], { trip }) };
}
const insertPlace = async (enrolmentId: string, routeId: string, over: Partial<typeof busPlace.$inferInsert> = {}) => {
  const [e] = await db().select().from(enrolment).where(eq(enrolment.id, enrolmentId));
  return db()
    .insert(busPlace)
    .values({
      enrolmentId,
      institutionId: e!.institutionId,
      academicYearId: e!.academicYearId,
      routeId,
      areaId: e!.areaId!,
      position: 1,
      firstDay: "2027-05-01",
      addedBy: OFFICER,
      ...over,
    });
};

describe("what the database keeps of a place", () => {
  it("has one place for a child on any day, a cancelled one aside", async () => {
    const { routeId } = await line();
    const id = await rider(a.id, areaA);
    await insertPlace(id, routeId, { lastDay: "2027-05-31" });
    expect(await broken(insertPlace(id, routeId, { firstDay: "2027-05-31" }))).toBe("bus_place_one");
    expect(await broken(insertPlace(id, routeId, { firstDay: "2027-06-01" }))).toBe("");
    expect(await broken(insertPlace(id, routeId, { firstDay: "2028-01-01" }))).toBe("bus_place_one");
    await db().update(busPlace).set({ cancelledAt: new Date() }).where(eq(busPlace.enrolmentId, id));
    expect(await broken(insertPlace(id, routeId, { firstDay: "2027-05-15" }))).toBe("");
  });

  it("is a child's bus line to the leaving day, for who asks while the child is at school (parents, gap 20)", async () => {
    const { routeId } = await line();
    const id = await rider(a.id, areaA);
    await insertPlace(id, routeId, { lastDay: "2027-05-31" });
    await withActor(SUPER, "test", (tx) =>
      tx
        .update(enrolment)
        .set({ ...withdrawn, statusEffectiveDate: "2027-05-31" })
        .where(eq(enrolment.id, id)),
    );
    const lineAs = (status: "enrolled" | "withdrawn") => busLine({ id, uses: true, until: null, status });
    expect(await lineAs("enrolled")).toMatch(/ route$/);
    expect(await lineAs("withdrawn")).toBeNull(); // the office's page reads the status
    on("2027-06-01");
    expect(await lineAs("enrolled")).toBe("Not assigned");
    on(TODAY);
  });

  it("refuses a route or an area of the other institution", async () => {
    const { routeId } = await line();
    const theirBus = await addBus([b.id]);
    const theirRoute = await addRoute(b.id, theirBus, [areaB]);
    const id = await rider(a.id, areaA);
    expect(await broken(insertPlace(id, theirRoute))).toBe("bus_place_route_fk");
    expect(await broken(insertPlace(id, routeId, { areaId: areaB }))).toBe("bus_place_area_fk");
    expect(await broken(insertPlace(id, routeId, { institutionId: b.id }))).toBe("bus_place_enrolment_fk");
  });

  it("never deletes a place, and never changes or deletes a note", async () => {
    const { routeId } = await line();
    const id = await rider(a.id, areaA);
    await insertPlace(id, routeId);
    await db().insert(transportNote).values({ enrolmentId: id, summary: "Placed", createdBy: OFFICER });
    const own = eq(transportNote.enrolmentId, id);
    await expect(db().delete(busPlace).where(eq(busPlace.enrolmentId, id))).rejects.toThrow();
    await expect(db().update(transportNote).set({ summary: "Other" }).where(own)).rejects.toThrow();
    await expect(db().delete(transportNote).where(own)).rejects.toThrow();
    expect(await placeRows(id)).toHaveLength(1);
    expect(await notesOf(id)).toEqual([{ summary: "Placed", reason: null }]);
  });
});

describe("Place (R2)", () => {
  it("puts a child last in the trip's order, over both institutions of a shared bus", async () => {
    const busId = await addBus([a.id, b.id]);
    const ours = await addRoute(a.id, busId, [areaA], { name: "Ours" });
    const theirs = await addRoute(b.id, busId, [areaB]);
    const first = await rider(a.id, areaA, { pickupPoint: "Blue gate" });
    const second = await rider(b.id, areaB);
    const third = await rider(a.id, areaA);
    asCoordinator();
    expect(await place(first, ours)).toBe("ok");
    asCoordinator(b.id);
    expect(await place(second, theirs)).toBe("ok");
    asCoordinator();
    expect(await place(third, ours)).toBe("ok");
    expect([await numberOf(first), await numberOf(second), await numberOf(third)]).toEqual([1, 2, 3]);
    expect(await placeRows(first)).toMatchObject([
      {
        routeId: ours,
        areaId: areaA,
        pickupPoint: "Blue gate",
        position: 1,
        firstDay: TODAY,
        lastDay: null,
        addedBy: OFFICER,
        cancelledAt: null,
      },
    ]);
    expect(await notesOf(first)).toEqual([{ summary: "Placed on the Ours route", reason: null }]);
  });

  it("is only on a route that covers the child's area, of the child's institution", async () => {
    const { routeId, busId } = await line();
    const elsewhere = await addRoute(a.id, busId, [uncovered]);
    const theirBus = await addBus([b.id]);
    const theirRoute = await addRoute(b.id, theirBus, [areaB]);
    const id = await rider(a.id, areaA);
    asCoordinator();
    for (const route of [elsewhere, theirRoute]) expect(await place(id, route)).toBe("no_route");
    expect(await placeRows(id)).toEqual([]);
    expect(await place(id, routeId)).toBe("ok");
  });

  it("asks for a reason on a full trip, and keeps it in the note", async () => {
    const { routeId } = await line(1);
    const first = await rider(a.id, areaA);
    const second = await rider(a.id, areaA);
    asCoordinator();
    expect(await place(first, routeId)).toBe("ok");
    expect(await place(second, routeId)).toBe("full");
    expect(await placeRows(second)).toEqual([]);
    expect(await place(second, routeId, "Sits with a sister")).toBe("ok");
    expect(await notesOf(second)).toMatchObject([{ reason: "Sits with a sister" }]);
  });

  it("is only for a child who uses transport, is billed for it, has not left and has no place", async () => {
    const { routeId } = await line();
    const unbilled = await rider(a.id, areaA, { billed: false });
    const walks = await pupil(a.id);
    const left = await rider(a.id, areaA);
    await withActor(SUPER, "test", (tx) => tx.update(enrolment).set(withdrawn).where(eq(enrolment.id, left))); // prettier-ignore
    asCoordinator();
    expect(await placeAction(unbilled, undefined, form({ routeId }))).toMatchObject({
      error: {
        code: "not_billed",
        message: "No transport fee: Baniyas had no price. A student is placed once the bus is billed.",
      },
    });
    expect(await place(walks, routeId)).toBe("not_riding");
    expect(await place(left, routeId)).toBe("not_riding");
    for (const id of [unbilled, walks, left]) expect(await placeRows(id)).toEqual([]);
    const id = await rider(a.id, areaA);
    expect(await place(id, routeId)).toBe("ok");
    expect(await place(id, routeId)).toBe("placed");
    expect(await placeRows(id)).toHaveLength(1);
  });

  it("starts with the first month the bus is billed", async () => {
    const { routeId } = await line();
    const id = await rider(a.id, areaA, { ticks: 0b1111 << 5 }); // September to December
    asCoordinator();
    expect(await place(id, routeId)).toBe("ok");
    expect(await placeRows(id)).toMatchObject([{ firstDay: "2027-09-01" }]);
  });

  it("moves no fee, enrolment or document of a child with an admission letter, who has no division yet", async () => {
    realBus = await addBus([RLC]);
    const baniyas = await areaId("Baniyas");
    realRoute = await addRoute(RLC, realBus, [baniyas]);
    const form1 = await f.submit({ transportOptIn: "yes" });
    await f.confirm(form1);
    expect(code(await approveApplication(OFFICER, form1))).toBe("ok");
    const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, form1));
    expect(e).toMatchObject({ divisionId: null, status: "approved" });
    const before = await untouched([e!.id]);
    expect(before.documents.length).toBeGreaterThan(0);
    signIn("transport_coordinator", RLC);
    expect(await place(e!.id, realRoute)).toBe("ok");
    expect(await untouched([e!.id])).toEqual(before);
    expect(await save(e!.id, { routeId: "off" })).toBe("ok");
    expect(await untouched([e!.id])).toEqual(before);
  });

  it("is for transport.manage at the child's institution alone", async () => {
    const { routeId } = await line();
    const id = await rider(a.id, areaA);
    asCoordinator(b.id);
    expect(await place(id, routeId)).toBe("not_found");
    signIn("admission_officer", a.id);
    expect(await place(id, routeId)).toBe("not_found");
    expect(await placeRows(id)).toEqual([]);
    signIn("institution_admin", a.id);
    expect(await place(id, routeId)).toBe("ok");
  });

  it("gives the last seat to one of two coordinators who ask at the same moment", async () => {
    for (let i = 0; i < 3; i++) {
      const busId = await addBus([a.id, b.id], { seats: 1 });
      const sides = [
        { at: a.id, route: await addRoute(a.id, busId, [areaA]), child: await rider(a.id, areaA) },
        { at: b.id, route: await addRoute(b.id, busId, [areaB]), child: await rider(b.id, areaB) },
      ];
      // each call reads the session as it starts
      const results = await Promise.all(
        sides.map((s) => {
          asCoordinator(s.at);
          return place(s.child, s.route);
        }),
      );
      expect(results.sort()).toEqual(["full", "ok"]);
    }
  });
});

describe("Transport behind the switch (R3)", () => {
  const three = async () => {
    const own = await line();
    const ids = [await rider(a.id, areaA), await rider(a.id, areaA), await rider(a.id, areaA)];
    asCoordinator();
    for (const id of ids) expect(await place(id, own.routeId)).toBe("ok");
    return { ...own, ids };
  };
  const order = async (ids: string[]) => Promise.all(ids.map(numberOf));

  it("unlocks for the coordinator and not for an admission officer", async () => {
    const id = await rider(a.id, areaA);
    asCoordinator();
    expect(await unlockAction("enrolment", "transport", id)).toEqual({ ok: true });
    signIn("admission_officer", a.id);
    expect((await unlockAction("enrolment", "transport", id)).ok).toBe(false);
    asCoordinator(b.id);
    expect((await unlockAction("enrolment", "transport", id)).ok).toBe(false);
    expect(
      await db().select().from(unlockEvent).where(and(eq(unlockEvent.recordId, id), eq(unlockEvent.section, "transport"))), // prettier-ignore
    ).toHaveLength(1);
  });

  it("takes another route: its number stays on the same trip, and goes to the end of another", async () => {
    const { busId, ids } = await three();
    const same = await addRoute(a.id, busId, [areaA], { name: "Same trip" });
    const other = await line();
    const there = await rider(a.id, areaA);
    expect(await place(there, other.routeId)).toBe("ok");
    const [first] = ids;
    on("2027-05-12");
    expect(await save(first!, { routeId: same })).toBe("ok");
    expect(await placeOf(first!)).toMatchObject({ routeId: same, number: 1 });
    expect(await placeRows(first!)).toMatchObject([
      { lastDay: "2027-05-11", cancelledAt: null },
      { routeId: same, firstDay: "2027-05-12", lastDay: null, position: 1 },
    ]);
    // the same day: the place it replaces never began
    expect(await save(first!, { routeId: other.routeId })).toBe("ok");
    expect(await placeOf(first!)).toMatchObject({ routeId: other.routeId, number: 2, of: 2 });
    const rows = await placeRows(first!);
    expect(rows.find((r) => r.routeId === same)!.cancelledAt).not.toBeNull();
    expect(await order(ids.slice(1))).toEqual([1, 2]);
    expect((await notesOf(first!)).at(-1)!.summary).toContain("Moved from the Same trip route to the");
    on(TODAY);
  });

  it("asks for a reason before a full trip, not for another route of the same one", async () => {
    const full = await line(1);
    const own = await line(1);
    const same = await addRoute(a.id, own.busId, [areaA]);
    const [id, sitting] = [await rider(a.id, areaA), await rider(a.id, areaA)];
    asCoordinator();
    expect(await place(id, own.routeId)).toBe("ok");
    expect(await place(sitting, full.routeId)).toBe("ok");
    expect(await save(id, { routeId: full.routeId })).toBe("full");
    expect((await placeOf(id))!.routeId).toBe(own.routeId);
    expect(await save(id, { routeId: same })).toBe("ok");
    expect(await save(id, { routeId: full.routeId, reason: "Moved house" })).toBe("ok");
    expect((await notesOf(id)).at(-1)!.reason).toBe("Moved house");
  });

  it("refuses a route that does not cover the area", async () => {
    const { busId, ids } = await three();
    const elsewhere = await addRoute(a.id, busId, [uncovered]);
    expect(await save(ids[0]!, { routeId: elsewhere })).toBe("no_route");
  });

  it("takes another number, the others keeping their order", async () => {
    const { ids } = await three();
    expect(await save(ids[2]!, { number: "1" })).toBe("ok");
    expect(await order(ids)).toEqual([2, 3, 1]);
    expect((await notesOf(ids[2]!)).at(-1)!.summary).toBe("Pick-up order 1, before it was 3");
    expect(await save(ids[2]!, { number: "2" })).toBe("ok");
    expect(await order(ids)).toEqual([1, 3, 2]);
    expect(await save(ids[0]!, { number: "4" })).toBe("invalid");
    expect(await save(ids[0]!, { number: "0" })).toBe("invalid");
    expect(await order(ids)).toEqual([1, 3, 2]);
  });

  it("numbers children who start later together, over both institutions of a shared bus", async () => {
    asCoordinator();
    const busId = await addBus([a.id, b.id]);
    const ours = await addRoute(a.id, busId, [areaA]);
    const theirs = await addRoute(b.id, busId, [areaB]);
    const x = await rider(a.id, areaA, { ticks: 0b1111 << 5 }); // from September
    const y = await rider(b.id, areaB, { ticks: 0b1111 << 5 });
    expect(await place(x, ours)).toBe("ok");
    asCoordinator(b.id);
    expect(await place(y, theirs)).toBe("ok");
    expect([await placeOf(x), await placeOf(y)]).toMatchObject([
      { number: 1, of: 2 },
      { number: 2, of: 2 },
    ]);
    expect(await save(y, { number: "1" })).toBe("ok");
    on("2027-09-02");
    expect([await numberOf(y), await numberOf(x)]).toEqual([1, 2]);
    on(TODAY);
  });

  it("refuses a number typed for the bus the route has left since", async () => {
    asCoordinator();
    const { routeId } = await line();
    const other = await line();
    const id = await rider(a.id, areaA);
    expect(await place(id, routeId)).toBe("ok");
    const now = (await placeOf(id))!;
    const seen = placeStamp(now, now.number);
    await db().update(busRoute).set({ busId: other.busId }).where(eq(busRoute.id, routeId));
    expect(await save(id, { routeId: "off", seen })).toBe("stale");
  });

  it("answers several saves on one bus at the same moment, each with its own connection only", async () => {
    asCoordinator();
    const { routeId } = await line();
    const ids = await Promise.all(Array.from({ length: 5 }, () => rider(a.id, areaA)));
    for (const id of ids) expect(await place(id, routeId)).toBe("ok");
    const began = performance.now();
    // more than the pool holds; whoever is first moves the others' numbers, so those are told to look again
    const codes = await Promise.all(ids.map((id) => save(id, { number: "1" })));
    expect(codes.filter((c) => c !== "ok" && c !== "stale")).toEqual([]);
    expect(codes).toContain("ok");
    expect(performance.now() - began).toBeLessThan(10_000); // a blocked pool gives up after 20 seconds
  });

  it("takes a child off the bus from today, keeping the days ridden", async () => {
    const { ids } = await three();
    expect(await save(ids[0]!, { routeId: "off" })).toBe("ok");
    expect(await placeOf(ids[0]!)).toBeNull();
    expect((await placeRows(ids[0]!))[0]!.cancelledAt).not.toBeNull(); // it began today
    on("2027-05-12");
    expect(await save(ids[1]!, { routeId: "off" })).toBe("ok");
    expect(await placeRows(ids[1]!)).toMatchObject([{ lastDay: "2027-05-11", cancelledAt: null }]);
    expect(await numberOf(ids[2]!)).toBe(1);
    expect((await notesOf(ids[1]!)).at(-1)!.summary).toContain("Taken off the");
    on(TODAY);
  });

  it("refuses a form somebody else has saved over, and the other institution", async () => {
    const { ids } = await three();
    const now = (await placeOf(ids[2]!))!;
    const seen = placeStamp(now, now.number);
    expect(await save(ids[2]!, { number: "1" })).toBe("ok");
    expect(await save(ids[2]!, { number: "2", seen })).toBe("stale");
    expect(await save(ids[2]!, { routeId: "off", seen })).toBe("stale");
    expect(await numberOf(ids[2]!)).toBe(1);
    const shown = (await placeOf(ids[0]!))!;
    const fields = { routeId: "off", seen: placeStamp(shown, shown.number) };
    asCoordinator(b.id);
    expect(code(await savePlaceAction(ids[0]!, form(fields)))).toBe("not_found");
    signIn("admission_officer", a.id);
    expect(code(await savePlaceAction(ids[0]!, form(fields)))).toBe("not_found");
    expect(await placeOf(ids[0]!)).not.toBeNull();
  });
});
