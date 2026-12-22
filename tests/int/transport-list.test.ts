import "./setup";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { area, busPlace, enrolment, exportLog } from "@/lib/db/schema";
import { busTrips, orderStamp } from "@/lib/db/transport/bus-list";
import { withActor } from "@/lib/db/with-actor";
import { printBusList } from "@/lib/workflows/transport/print";
import { cleanBooks, SUPER, testBooks, type TestBooks } from "./books";
import { code, OFFICER } from "./forms";
import { addBus, addRoute, ALL_MONTHS, cleanRiders, coordinator, notesOf, placeRows, rider, untouched, withdrawn } from "./riders"; // prettier-ignore
import { rolesFor } from "./users";

// Stage 3 tasks 5.1 and 5.2: a bus's list in one order over both institutions, and its printing. The session is
// stubbed; the actions, the workflows, the pages' guards and the database are real. The clock stands at 10 May 2027.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { placeAction, saveOrderAction } = await import("@/lib/actions/bus-places");
const { unlockAction } = await import("@/lib/actions/unlock");
const { default: StudentPage } = await import("@/app/(staff)/transport/students/[enrolmentId]/page");
const { default: BusPage } = await import("@/app/(staff)/transport/buses/[id]/page");

const TODAY = "2027-05-10";
const on = (day: string) => vi.setSystemTime(new Date(`${day}T08:00:00Z`));
let a: TestBooks;
let b: TestBooks;
let areaA: string;
let areaB: string;
const buses: string[] = [];

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T08:00:00Z`) });
  [a, b] = [await testBooks("TLA", null), await testBooks("TLB", null)];
  const areaOf = async (at: string) => (await db().select({ id: area.id }).from(area).where(eq(area.institutionId, at)))[0]!.id; // prettier-ignore
  [areaA, areaB] = [await areaOf(a.id), await areaOf(b.id)];
});
afterAll(async () => {
  vi.useRealTimers();
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    for (const id of buses) await tx.execute(sql`delete from export_log where filters->>'busId' = ${id}`);
  });
  await cleanRiders([a?.id, b?.id].filter((id) => id !== undefined));
  if (a && b) await cleanBooks([a.id, b.id]);
});

const signIn = (role: Role, at: string) => {
  session.user = { id: OFFICER, ...rolesFor(role, [at]), isActive: true, institutionIds: [at], fullName: "Test", email: null, employmentId: null } satisfies SessionUser; // prettier-ignore
};
const asCoordinator = (at = a.id) => signIn("transport_coordinator", at);

/** A shared bus with a route of each institution on its first trip, and three children placed: ours, theirs, ours. */
let made = 0;
async function shared() {
  const n = ++made; // a route's name is one for its institution
  const busId = await addBus([a.id, b.id]);
  buses.push(busId);
  const ours = await addRoute(a.id, busId, [areaA], { name: `Ours ${n}` });
  const theirs = await addRoute(b.id, busId, [areaB], { name: `Theirs ${n}` });
  const riders: string[] = [];
  for (const [at, areaId, route, name] of [
    [a, areaA, ours, "Aisha Example"],
    [b, areaB, theirs, "Bilal Example"],
    [a, areaA, ours, "Sara Example"],
  ] as const) {
    const id = await rider(at.id, areaId, { name, pickupPoint: `${name}'s gate` });
    asCoordinator(at.id);
    const form = new FormData();
    form.set("routeId", route);
    expect(code(await placeAction(id, undefined, form))).toBe("ok");
    riders.push(id);
  }
  return { busId, riders };
}

const list = async (busId: string, trip = 1) => (await busTrips(busId)).find((t) => t.trip === trip)!;
const names = async (busId: string) => (await list(busId)).rows.map((r) => `${r.number} ${r.name}`);
/** Behind the switch: the numbers typed in the order the list shows, with what it showed unless given. */
async function save(busId: string, numbers: (number | string)[], seen?: string) {
  const { rows } = await list(busId);
  const form = new FormData();
  form.set("seen", seen ?? orderStamp(rows));
  rows.forEach((r, i) => form.set(`order.${r.placeId}`, String(numbers[i])));
  return code(await saveOrderAction(busId, 1, form));
}
const notFound = (page: Promise<unknown>) => expect(page).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" }); // prettier-ignore

describe("the list on a bus's page (R6)", () => {
  it("holds both institutions in one order, changed by either coordinator, and no fee moves", async () => {
    const { busId, riders } = await shared();
    expect((await list(busId)).routes).toEqual(["Ours 1", "Theirs 1"]);
    expect(await names(busId)).toEqual(["1 Aisha Example", "2 Bilal Example", "3 Sara Example"]);
    expect((await list(busId)).rows[1]).toMatchObject({
      institutionId: b.id,
      pickupPoint: "Bilal Example's gate",
    });
    const before = await untouched(riders);
    asCoordinator(b.id);
    expect(code(await unlockAction("bus", "order", busId))).toBe("ok");
    // a tie keeps the earlier order, a gap closes: Sara first, then Aisha and Bilal as they were
    expect(await save(busId, [7, 7, 1])).toBe("ok");
    expect(await names(busId)).toEqual(["1 Sara Example", "2 Aisha Example", "3 Bilal Example"]);
    expect((await notesOf(riders[2]!)).at(-1)).toEqual({ summary: "Pick-up order 1, before it was 3", reason: null });
    expect((await notesOf(riders[0]!)).at(-1)!.summary).toBe("Pick-up order 2, before it was 1");
    expect(await untouched(riders)).toEqual(before);
    // only who moved has a note
    asCoordinator();
    expect(await save(busId, [1, 3, 2])).toBe("ok");
    expect((await notesOf(riders[2]!)).length).toBe(2);
  });

  it("refuses an order typed over a list that has changed, and a number under 1", async () => {
    const { busId, riders } = await shared();
    const seen = orderStamp((await list(busId)).rows);
    asCoordinator();
    expect(await save(busId, [3, 2, 1])).toBe("ok");
    const after = await names(busId);
    expect(await save(busId, [1, 2, 3], seen)).toBe("stale");
    expect(await save(busId, [0, 1, 2])).toBe("invalid");
    expect(await save(busId, ["", 1, 2])).toBe("invalid");
    expect(await names(busId)).toEqual(after);
    expect((await notesOf(riders[1]!)).length).toBe(1); // the placing alone: Bilal kept the second place
  });

  it("answers several saves at the same moment, each on its own connection only", async () => {
    const { busId } = await shared();
    asCoordinator();
    const began = performance.now();
    const codes = await Promise.all(Array.from({ length: 5 }, () => save(busId, [3, 1, 2]))); // more than the pool holds
    expect(codes.sort()).toEqual(["ok", "stale", "stale", "stale", "stale"]);
    expect(performance.now() - began).toBeLessThan(10_000); // a blocked pool gives up after 20 seconds
  });

  it("is nothing to a coordinator who does not use the bus, or to an officer of one that does", async () => {
    const { busId } = await shared();
    const busOnly = await addBus([a.id]);
    const before = await names(busId);
    const stranger = (bus: string) => async () => {
      expect(code(await unlockAction("bus", "order", bus))).toBe("not_found");
      expect(await save(bus, [3, 2, 1])).toBe("not_found");
      await notFound(BusPage({ params: Promise.resolve({ id: bus }), searchParams: Promise.resolve({}) }));
    };
    asCoordinator(b.id);
    await stranger(busOnly)();
    expect(await printBusList(await coordinator(b.id), busOnly)).toBeNull();
    signIn("admission_officer", a.id);
    await stranger(busId)();
    expect(await names(busId)).toEqual(before);
  });

  it("does not open the other institution's child to a coordinator", async () => {
    const { riders } = await shared();
    const page = (id: string) =>
      StudentPage({ params: Promise.resolve({ enrolmentId: id }), searchParams: Promise.resolve({}) });
    asCoordinator();
    await expect(page(riders[0]!)).resolves.toBeTruthy();
    await notFound(page(riders[1]!));
  });
});

describe("who is on the printed list on a day (R9)", () => {
  it("leaves out a skipped month, one who starts later and one who left; July shows September", async () => {
    const busId = await addBus([a.id]);
    buses.push(busId);
    const routeId = await addRoute(a.id, busId, [areaA]);
    const notMay = await rider(a.id, areaA, { name: "Skips May", ticks: ALL_MONTHS & ~0b10 });
    const later = await rider(a.id, areaA, { name: "From September" });
    const leaver = await rider(a.id, areaA, { name: "Left" });
    const stays = await rider(a.id, areaA, { name: "Stays" });
    for (const [i, [id, firstDay]] of (
      [
        [notMay, "2027-04-01"],
        [later, "2027-09-01"],
        [leaver, "2027-04-01"],
        [stays, "2027-04-01"],
      ] as const
    ).entries()) {
      const [e] = await db().select().from(enrolment).where(eq(enrolment.id, id));
      await db()
        .insert(busPlace)
        .values({
          enrolmentId: id,
          institutionId: a.id,
          academicYearId: e!.academicYearId,
          routeId,
          areaId: areaA,
          position: i + 1,
          firstDay,
          addedBy: OFFICER,
        });
    }
    await withActor(SUPER, "test", (tx) => tx.update(enrolment).set(withdrawn).where(eq(enrolment.id, leaver)));
    expect(await names(busId)).toEqual(["2 Stays"]);
    expect((await list(busId)).skipped).toEqual([TODAY]);
    on("2027-07-10");
    expect(await names(busId)).toEqual(["1 Skips May", "2 From September", "3 Stays"]);
    on(TODAY);
    // moved while one skips: the number of the one not shown is kept
    asCoordinator();
    expect(await save(busId, [1])).toBe("ok");
    expect((await placeRows(notMay))[0]!.position).toBe(1);

    const printed = await printBusList(await coordinator(a.id), busId);
    expect(printed!.trips).toHaveLength(1);
    expect(printed!.trips[0]!.rows.map((r) => r.name)).toEqual(["Stays"]);
    const rows = await db()
      .select()
      .from(exportLog)
      .where(sql`${exportLog.filters}->>'busId' = ${busId}`);
    expect(rows).toMatchObject([{ what: "bus_list", actorUserId: OFFICER, filters: { day: TODAY }, rowCount: 1 }]);
  });
});
