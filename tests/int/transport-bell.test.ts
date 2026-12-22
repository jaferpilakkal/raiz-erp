import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/lib/authz";
import { bell } from "@/lib/db/bell";
import { db } from "@/lib/db/client";
import { enrolment } from "@/lib/db/schema";
import { menuCounts } from "@/lib/db/menu";
import { busTrips } from "@/lib/db/transport/bus-list";
import { busList } from "@/lib/db/transport/buses";
import { pendingTransport, transportOpen } from "@/lib/db/transport/needs";
import { transportRequests } from "@/lib/db/transport/requests";
import { transportStudents } from "@/lib/db/transport/students";
import { withActor } from "@/lib/db/with-actor";
import { portalsOf } from "@/lib/portals";
import { askTransportInput } from "@/lib/validators/transport-requests";
import { placeStudent } from "@/lib/workflows/transport/places";
import { askTransport } from "@/lib/workflows/transport/requests";
import { ADMIN, pupil, SUPER } from "./books";
import { code, OFFICER } from "./forms";
import {
  addBus,
  addRoute,
  ALL_MONTHS,
  cleanSchools,
  clock,
  coordinator,
  nextYear,
  rider,
  school,
  withdrawn,
  type School,
} from "./riders";
import { authUserFor } from "./users";

// Stage 3 tasks 8.4 and 8.5 (R1): the dashboard's figures, Needs action, the bell and the menu's numbers. The clock
// stands on Monday 25 October 2027; the year from 1 April 2027 bills April to June and September to March.
vi.mock("@/lib/db/client", async (real) => {
  const actual = await real<typeof import("@/lib/db/client")>();
  return { ...actual, db: vi.fn(actual.db) };
});
const TODAY = "2027-10-25";
const OCT = 6;
let a: School;
let b: School;
let busId: string;
const id: Record<string, string> = {};

const set = (enrolmentId: string, values: Partial<typeof enrolment.$inferInsert>) =>
  withActor(SUPER, "test", (tx) => tx.update(enrolment).set(values).where(eq(enrolment.id, enrolmentId)));
const place = async (at: School, enrolmentId: string, routeId: string) =>
  expect(code(await placeStudent(coordinator(at.id), { enrolmentId, routeId }))).toBe("ok");
const ask = async (enrolmentId: string, over: Record<string, unknown>) =>
  expect(code(await askTransport(OFFICER, askTransportInput.parse({ enrolmentId, ...over })))).toBe("ok");
const reader = (user: AuthUser) => ({ ...user, employmentId: null });
const lines = async (user: AuthUser) =>
  (await bell(reader(user))).filter((i) => i.href.startsWith("/transport")).map((i) => i.text);

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-05-10T08:00:00Z") });
  [a, b] = [await school("TBA"), await school("TBB")];
  const { Baniyas, "Al Wathba": wathba } = a.areas as Record<string, string>;
  // one bus of both institutions, two seats a trip
  busId = await addBus([a.id, b.id], { number: "Bus 1", seats: 2 });
  const first = await addRoute(a.id, busId, [Baniyas!], { name: "Baniyas" });
  const second = await addRoute(a.id, busId, [wathba!], { name: "Wathba", trip: 2 });
  const theirs = await addRoute(b.id, busId, [b.areas.Baniyas!], { name: "Theirs" });

  id.amal = await rider(a.id, Baniyas!, { name: "Amal Example" });
  await place(a, id.amal, first);
  id.theirs = await rider(b.id, b.areas.Baniyas!, { name: "Bilal Example" });
  await place(b, id.theirs, theirs); // the first trip is full
  id.wadi = await rider(a.id, wathba!, { name: "Celine Example" });
  await place(a, id.wadi, second);
  id.skips = await rider(a.id, wathba!, { name: "Dana Example", ticks: ALL_MONTHS & ~(1 << OCT) });
  await place(a, id.skips, second); // skips this month, keeps the seat
  id.waiting = await rider(a.id, Baniyas!, { name: "Eman Example" });
  id.unbilled = await rider(a.id, Baniyas!, { name: "Farah Example", billed: false });
  id.stopped = await rider(a.id, Baniyas!, { name: "Gita Example" });
  await set(id.stopped, { transportUntil: "2027-09-30" });
  id.left = await rider(a.id, Baniyas!, { name: "Huda Example" });
  await set(id.left, withdrawn);
  id.walks = await pupil(a.id, "Iman Example");
  await set(id.waiting, { approvedAt: new Date("2027-10-20T08:00:00Z") }); // last week
  await set(id.unbilled, { approvedAt: new Date("2027-08-01T08:00:00Z") });

  id.next = await nextYear(id.amal, a, { areaId: Baniyas! });
  await set(id.next, { transportCheck: "next_year", transportCheckOn: "2027-10-22" });
  await set(id.wadi, { transportCheck: "address", transportCheckOn: "2027-10-24" });

  clock(TODAY);
  await ask(id.walks, { kind: "start", areaId: wathba, pickupPoint: "Villa 8", months: ALL_MONTHS & ~0b11111111 });
  await ask(id.wadi, { kind: "stop", months: ALL_MONTHS & ~0b11111111 });
}, 90_000);
afterAll(async () => {
  vi.useRealTimers();
  await cleanSchools([a?.id, b?.id].filter((i) => i !== undefined));
}, 60_000);

describe("the dashboard's figures and lines (R1)", () => {
  it("are the pages' own for the same day", async () => {
    const d = await transportOpen(a.id);
    const page = await transportStudents(a.id);
    expect([d.students, d.unassigned, d.waiting]).toEqual([
      page.length,
      page.filter((c) => !c.place).length,
      (await transportRequests(a.id)).waiting.length,
    ]);
    // the stopped and the withdrawn are not on it; next year's child is not counted beside this year's
    expect([d.students, d.unassigned, d.waiting]).toEqual([5, 2, 2]);
    // Seats as R5 counts them: both institutions, the child who skips the month too; the bus's list leaves that one out
    expect((await busList(a.id))[0]).toMatchObject({ students: [2, 2], seats: 2 });
    expect((await busTrips(busId)).map((t) => t.rows.length + t.skipped.length)).toEqual([2, 2]);
  });

  it("says each thing that waits, in the drawing's words", async () => {
    const { needs } = await transportOpen(a.id);
    expect(needs.map((n) => [n.title, n.note, n.href])).toEqual([
      ["Iman Example", "Asks to start in December, from Al Wathba", `/transport/requests?institution=${a.id}`],
      ["Celine Example", "Asks to stop from December", `/transport/requests?institution=${a.id}`],
      [
        "2 students not assigned",
        "One was approved last week",
        `/transport/students?institution=${a.id}&tab=unassigned`,
      ],
      [
        "Celine Example has a new address",
        "Saved by the office on 24 Oct 2027. Set the new area",
        `/transport/students/${id.wadi}?institution=${a.id}`,
      ],
      [
        "Check next year's transport for Amal Example",
        "2028–2029",
        `/transport/students/${id.next}?institution=${a.id}`,
      ],
    ]);
  });

  it("shows the other institution none of it", async () => {
    expect(await transportOpen(b.id)).toEqual({ students: 1, unassigned: 0, waiting: 0, needs: [] });
    expect(await lines(coordinator(b.id))).toEqual([]);
    expect(await pendingTransport(coordinator(b.id))).toEqual({ unassigned: 0, transportRequests: 0 });
  });
});

describe("the bell and the menu's numbers (§1.6)", () => {
  it("tell the coordinator, the institution admin and the super admin", async () => {
    for (const user of [coordinator(a.id), authUserFor(OFFICER, "institution_admin", a.id)]) {
      expect((await lines(user)).sort()).toEqual(
        [
          "Iman Example: Asks to start in December, from Al Wathba",
          "Celine Example: Asks to stop from December",
          "2 students not assigned: One was approved last week",
          "Celine Example has a new address: Saved by the office on 24 Oct 2027. Set the new area",
          "Check next year's transport for Amal Example: 2028–2029",
        ].sort(),
      );
    }
    // the super admin hears it of every institution, the newest thirty
    expect(await lines(ADMIN)).toContain("Celine Example: Asks to stop from December");
  });

  it("puts the two numbers on Students and Requests, and their sum on the tile", async () => {
    const user = reader(coordinator(a.id));
    const counts = await menuCounts(user);
    const tile = portalsOf(user, counts).find((p) => p.key === "transport")!;
    expect(tile.links.map((l) => [l.label, l.count])).toEqual([
      ["Dashboard", undefined],
      ["Students", 2],
      ["Buses", undefined],
      ["Routes", undefined],
      ["Requests", 2],
      ["Live map", undefined],
    ]);
    expect(tile.count).toBe(4);
  });

  // before the year, in a month it does not bill, after a stop and in next year
  it.each(["2027-03-01", "2027-07-10", "2027-09-30", TODAY, "2028-02-20", "2028-04-02"])(
    "counts who is not assigned as the Students page does on %s",
    async (day) => {
      const own = async (at: School) => (await transportStudents(at.id, day)).filter((c) => !c.place).length;
      expect((await pendingTransport(coordinator(a.id), day)).unassigned).toBe(await own(a));
      expect((await pendingTransport(coordinator(a.id, b.id), day)).unassigned).toBe((await own(a)) + (await own(b)));
    },
  );

  it("cost a login without the right no query", async () => {
    const officer = authUserFor(OFFICER, "admission_officer", a.id);
    vi.mocked(db).mockClear();
    expect(await pendingTransport(officer)).toEqual({ unassigned: 0, transportRequests: 0 });
    expect(await pendingTransport({ ...coordinator(a.id), isActive: false })).toMatchObject({ unassigned: 0 });
    expect(db).not.toHaveBeenCalled();
    expect(await lines(officer)).toEqual([]);
  });
});
