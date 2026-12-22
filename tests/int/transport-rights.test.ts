import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { ROLES, type Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { hrScope } from "@/lib/db/hr/scope";
import { bus, busRoute, transportRequest } from "@/lib/db/schema";
import { placeStudent } from "@/lib/workflows/transport/places";
import { askTransport } from "@/lib/workflows/transport/requests";
import { placePin } from "@/lib/workflows/transport/pin";
import { code, OFFICER } from "./forms";
import { SUPER } from "./books";
import { addRoute, ALL_MONTHS, cleanSchools, clock, coordinator, notesOf, placeRows, rider, school, untouched, type School } from "./riders"; // prettier-ignore
import { rolesFor } from "./users";

// Stage 3 task 8.7: every action of Transportation asked by every role, here and at the other institution. Whoever may
// not is answered as for a record that does not exist; whoever may gets past that, to a refusal that changes nothing.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const buses = await import("@/lib/actions/transport");
const routes = await import("@/lib/actions/bus-routes");
const places = await import("@/lib/actions/bus-places");
const changes = await import("@/lib/actions/transport-changes");
const requests = await import("@/lib/actions/transport-requests");
const { unlockAction } = await import("@/lib/actions/unlock");
const { default: StudentPage } = await import("@/app/(staff)/transport/students/[enrolmentId]/page");
const { default: BusPage } = await import("@/app/(staff)/transport/buses/[id]/page");
const { default: DashboardPage } = await import("@/app/(staff)/transport/page");
const { default: RequestsPage } = await import("@/app/(staff)/transport/requests/page");
const { default: MapPage } = await import("@/app/(staff)/transport/map/page");
const { GET: fileOf } = await import("@/app/api/transport-files/[kind]/[id]/route");

const MAY: readonly Role[] = ["super_admin", "transport_coordinator", "institution_admin"];
const as = (role: Role, institutionId: string): SessionUser => ({
  id: role === "super_admin" ? SUPER : OFFICER,
  ...rolesFor(role, [institutionId]),
  isActive: true,
  institutionIds: [institutionId],
  fullName: "Test",
  email: null,
  employmentId: null,
});

type Side = { at: School; busId: string; plate: string; routeId: string; child: string; placeId: string; request: string }; // prettier-ignore
let sides: [Side, Side];

async function side(at: School): Promise<Side> {
  const areaId = at.areas.Baniyas!;
  const plate = `R ${crypto.randomUUID().slice(0, 8)}`;
  session.user = as("transport_coordinator", at.id);
  expect(code(await ACTIONS.addBus!({ at, plate } as Side))).toBe("ok"); // with its driver and supervisor
  const [{ busId }] = await db().select({ busId: bus.id }).from(bus).where(eq(bus.plate, plate));
  const routeId = await addRoute(at.id, busId, [areaId], { name: "Baniyas" });
  const child = await rider(at.id, areaId, { pickupPoint: "Gate" });
  expect(code(await placeStudent(coordinator(at.id), { enrolmentId: child, routeId, reason: undefined }))).toBe("ok");
  expect(code(await placePin(OFFICER, { enrolmentId: child, lat: 24.3, lng: 54.6 }))).toBe("ok");
  const asked = { enrolmentId: child, kind: "skip" as const, months: 1 << 9, note: undefined };
  expect(code(await askTransport(OFFICER, asked))).toBe("ok");
  const [r] = await db().select().from(transportRequest).where(eq(transportRequest.enrolmentId, child));
  return { at, busId, plate, routeId, child, placeId: (await placeRows(child))[0]!.id, request: r!.id };
}
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-10-10T08:00:00Z") });
  clock("2027-10-10");
  sides = [await side(await school("TSA")), await side(await school("TSB"))];
}, 90_000);
afterAll(async () => {
  vi.useRealTimers();
  await cleanSchools((sides ?? []).map((s) => s.at.id));
}, 60_000);

const form = (fields: Record<string, string | number>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, String(v));
  return f;
};
const STALE = { seen: "an older one" };
const none = undefined;

/** Every action on the records of one side, each asked so that whoever may is refused further on (or changes nothing). */
const ACTIONS: Record<string, (s: Side) => Promise<{ ok: boolean; error?: { code: string } }>> = {
  // a plate that is taken
  addBus: (s) =>
    buses.addBusAction(none, form({ institutionIds: s.at.id, number: "Bus 9", plate: s.plate, seats: 22, driverName: "Rashid Example", driverMobile: "+971500000201", supervisorName: "Fatima Example", supervisorMobile: "+971500000202" })), // prettier-ignore
  saveBus: (s) =>
    buses.saveBusAction(s.busId, form({ institutionIds: s.at.id, number: "Bus 9", plate: s.plate, seats: 1, ...STALE })), // prettier-ignore
  saveDriver: (s) =>
    buses.saveCrewAction(s.busId, "driver", form({ change: "correct", name: "Rashid Example", mobile: "+971500000201", ...STALE })), // prettier-ignore
  saveSupervisor: (s) =>
    buses.saveCrewAction(s.busId, "supervisor", form({ change: "correct", name: "Fatima Example", mobile: "+971500000202", ...STALE })), // prettier-ignore
  saveTripTimes: (s) => buses.saveTripTimesAction(s.busId, form({ morningFrom: "06:15", morningTo: "07:45", ...STALE })), // prettier-ignore
  removeBus: (s) => buses.removeBusAction(s.busId), // a child has a place on it
  addRoute: (s) => routes.addRouteAction(s.at.id, none, form({ name: "Baniyas", busId: s.busId, areaIds: s.at.areas.Baniyas!, trip: 1 })), // prettier-ignore
  saveRoute: (s) => routes.saveRouteAction(s.routeId, form({ name: "Other", busId: s.busId, areaIds: s.at.areas.Baniyas!, trip: 1, ...STALE })), // prettier-ignore
  removeRoute: (s) => routes.removeRouteAction(s.routeId),
  place: (s) => places.placeAction(s.child, none, form({ routeId: s.routeId })), // placed already
  savePlace: (s) => places.savePlaceAction(s.child, form({ routeId: "off", ...STALE })),
  verifyPin: (s) => places.verifyPinAction(s.child, none, form(STALE)),
  saveOrder: (s) => places.saveOrderAction(s.busId, 1, form({ [`order.${s.placeId}`]: 1, ...STALE })),
  changeArea: (s) => changes.changeAreaAction(s.child, none, form({ areaId: s.at.areas["Al Wathba"]!, pickupPoint: "Villa 9", from: 8, reason: "Moved", shown: 1, ...STALE })), // prettier-ignore
  stopTransport: (s) => changes.stopTransportAction(s.child, none, form({ last: 8, reason: "Moved", shown: 1, ...STALE })), // prettier-ignore
  skipMonths: (s) => changes.skipMonthsAction(s.child, form({ months: ALL_MONTHS, reason: "Away", shown: 1, ...STALE })), // prettier-ignore
  addToTransport: (s) => changes.addToTransportAction(s.child, none, form({ areaId: s.at.areas.Baniyas!, pickupPoint: "Gate", months: 256, reason: "Asked", shown: 1, ...STALE })), // prettier-ignore
  acceptRequest: (s) => requests.acceptRequestAction(s.request, none, form({ shown: 1, ...STALE })),
};
/** These have no refusal to end in, so for whoever may they are done: they move no child, seat or fee. */
const DONE: typeof ACTIONS = {
  newPhoneCode: (s) => buses.newPhoneCodeAction(s.busId),
  ...Object.fromEntries(
    ["bus", "driver", "supervisor", "trip_times", "order"].map((section) => [
      `unlock ${section}`,
      (s: Side) => unlockAction("bus", section, s.busId),
    ]),
  ),
  "unlock route": (s) => unlockAction("bus_route", "route", s.routeId),
  "unlock transport": (s) => unlockAction("enrolment", "transport", s.child),
};
/** The same side with ids no record has. */
const unknown = (s: Side): Side => ({
  ...s,
  at: { ...s.at, id: crypto.randomUUID() },
  busId: crypto.randomUUID(),
  routeId: crypto.randomUUID(),
  child: crypto.randomUUID(),
  request: crypto.randomUUID(),
});
const state = async (s: Side) => ({
  child: await untouched([s.child]),
  places: await placeRows(s.child),
  notes: await notesOf(s.child),
  bus: (await db().select().from(bus).where(eq(bus.id, s.busId))).map((b) => ({ ...b, phoneCodeHash: 0, phoneCodeAt: 0 })), // prettier-ignore
  route: await db().select().from(busRoute).where(eq(busRoute.id, s.routeId)),
  request: await db().select().from(transportRequest).where(eq(transportRequest.id, s.request)),
});

describe("every action of Transportation (task 8.7)", () => {
  it("is on the list above", () => {
    const listed = [buses, routes, places, changes, requests].flatMap((m) => Object.keys(m));
    // saveCrewAction stands twice, for the driver and the supervisor; newPhoneCode is among DONE, decline has its own test
    expect(listed.sort()).toEqual(
      [
        ...Object.keys(ACTIONS).filter((k) => !["saveDriver", "saveSupervisor"].includes(k)),
        "saveCrew",
        "newPhoneCode",
        "declineRequest",
      ]
        .map((k) => `${k}Action`)
        .sort(),
    );
  });

  it.each(ROLES)(
    "%s: only at its own institution, and only with transport.manage",
    async (role) => {
      const before = await Promise.all(sides.map(state));
      for (const mine of sides)
        for (const target of sides) {
          session.user = as(role, mine.at.id);
          const allowed = MAY.includes(role) && (role === "super_admin" || mine === target);
          for (const [name, act] of Object.entries({ ...ACTIONS, ...DONE })) {
            const result = await act(target);
            const got = [name, mine === target, code(result)];
            if (!allowed) {
              expect(got).toEqual([name, mine === target, "not_found"]);
              expect(result).toEqual(await act(unknown(target)));
            } else if (name in DONE) expect(got).toEqual([name, mine === target, "ok"]);
            else {
              expect(result.ok).toBe(false);
              // refused for what was posted, not for who asked
              expect(["not_found", "invalid"]).not.toContain(got[2]);
            }
          }
          if (!allowed) {
            const declined = await requests.declineRequestAction(target.request, none, form({ reason: "No" }));
            expect(code(declined)).toBe("not_found");
          }
        }
      expect(await Promise.all(sides.map(state))).toEqual(before);
    },
    60_000,
  );
});

describe("the pages and files", () => {
  const opens = (page: () => Promise<unknown>) =>
    page().then(
      () => true,
      (e: { digest?: string }) => {
        expect(e.digest).toBe("NEXT_HTTP_ERROR_FALLBACK;404");
        return false;
      },
    );
  const searchParams = Promise.resolve({});

  it.each(ROLES)(
    "%s: a bus, a child's transport, and the portal's own pages",
    async (role) => {
      for (const mine of sides)
        for (const target of sides) {
          session.user = as(role, mine.at.id);
          const allowed = MAY.includes(role) && (role === "super_admin" || mine === target);
          const bus = () => BusPage({ params: Promise.resolve({ id: target.busId }), searchParams });
          expect([mine === target, await opens(bus)]).toEqual([mine === target, allowed]);
          // the fee readers open a child's transport too, read only (gap 1)
          const reads = allowed || ((role === "accountant" || role === "admission_officer") && mine === target);
          const child = () => StudentPage({ params: Promise.resolve({ enrolmentId: target.child }), searchParams });
          expect([mine === target, await opens(child)]).toEqual([mine === target, reads]);
          const file = await fileOf(new Request("http://localhost/x"), { params: Promise.resolve({ kind: "mulkiyah", id: target.busId }) }); // prettier-ignore
          expect(file.status).toBe(404); // none is stored: whoever may learns no more than whoever may not
          for (const Page of [DashboardPage, RequestsPage, MapPage]) {
            const page = () => Page({ searchParams: Promise.resolve({ institution: target.at.id }) });
            // another institution's id shows one's own
            expect(await opens(page)).toBe(MAY.includes(role));
          }
          // ...because the pages' scope keeps to one's own institution: only the super admin's follows the id
          if (MAY.includes(role)) {
            const scope = await hrScope(as(role, mine.at.id), target.at.id, ["transport.manage"]);
            const shown = role === "super_admin" ? target.at.id : mine.at.id;
            expect([role, mine === target, scope?.one.id]).toEqual([role, mine === target, shown]);
          }
        }
    },
    60_000,
  );
});
