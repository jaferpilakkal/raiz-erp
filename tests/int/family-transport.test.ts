import "./setup";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AcceptWindow } from "@/components/transport/RequestWindows";
import { db } from "@/lib/db/client";
import { familyTabs, familyYears } from "@/lib/db/family/children";
import { askWindow, familyTransport, type Choice } from "@/lib/db/family/transport";
import { busRoute, enrolment, family, familyLogin } from "@/lib/db/schema";
import { busTrips } from "@/lib/db/transport/bus-list";
import { transportRequests } from "@/lib/db/transport/requests";
import { seatCounts, tripOrder } from "@/lib/db/transport/places";
import { studentTransport } from "@/lib/db/transport/student";
import { transportStudents } from "@/lib/db/transport/students";
import { changeStatus } from "@/lib/workflows/students";
import { removeBus } from "@/lib/workflows/transport/buses";
import { removeRoute, routeStamp, saveRoute } from "@/lib/workflows/transport/routes";
import { placeStamp, placeStudent, savePlace } from "@/lib/workflows/transport/places";
import { ADMIN, pupil } from "./books";
import { code } from "./forms";
import { familyOf } from "./family";
import {
  addBus,
  addRoute,
  ALL_MONTHS,
  cleanSchools,
  clock,
  coordinator,
  nextYear,
  notesOf,
  rider,
  school,
  type School,
} from "./riders";
import { dropLogins } from "./staff";

// Stage 4 tasks 7.2 and 7.3: the parent's Transport, and a child who is leaving on a day to come. The year from 1 April
// 2027 bills April to June (bits 0 to 2) and September to March (bits 5 to 11).
const [NOV, DEC, JAN] = [7, 8, 9];
const bits = (...b: number[]) => b.reduce((m, x) => m | (1 << x), 0);
const from = (bit: number) => ALL_MONTHS & ~((1 << bit) - 1);

const auth = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/supabase", () => ({
  supabaseServer: async () => ({
    auth: { getUser: async () => ({ data: { user: auth.userId ? { id: auth.userId } : null } }) },
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
const { askTransportAction, placePinAction, takeBackTransportAction } = await import("@/lib/actions/family");

const TAG = `s4bus-${Date.now()}`;
const users: string[] = [];
let a: School;
let baniyas: string;
let wathba: string;
let routeId: string;
let busId: string;
type Kid = { enrolmentId: string; familyId: string; userId: string };
let rides: Kid;
let walks: Kid;
let other: Kid; // another family's
const NEIGHBOUR = `Nabil ${TAG}`; // another family's, on the same bus

/** A login for the family of a pupil made directly. */
async function signIn(enrolmentId: string): Promise<Kid> {
  const [e] = await db().select().from(enrolment).where(eq(enrolment.id, enrolmentId));
  const familyId = await familyOf(e!.studentId);
  await db().update(family).set({ loginEmail: `${TAG}-${users.length}@example.com`.toLowerCase() }).where(eq(family.id, familyId)); // prettier-ignore
  const [u] = await db().execute<{ id: string }>(
    sql`insert into auth.users (id, email, aud, role) values (gen_random_uuid(), ${`${TAG}-${users.length}@parents.example.test`}, 'authenticated', 'authenticated') returning id`,
  );
  users.push(u!.id);
  await db().insert(familyLogin).values({ familyId, userId: u!.id });
  return { enrolmentId, familyId, userId: u!.id };
}

const place = async (enrolmentId: string) =>
  expect(code(await placeStudent(coordinator(a.id), { enrolmentId, routeId, reason: undefined }))).toBe("ok");

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-10-10T08:00:00Z") });
  a = await school("S4T");
  [baniyas, wathba] = [a.areas.Baniyas!, a.areas["Al Wathba"]!];
  busId = await addBus([a.id], { number: "Bus 1", plate: `${TAG} 00001`, morningFrom: "06:15", morningTo: "07:45", afternoonFrom: "13:30", afternoonTo: "15:15" }); // prettier-ignore
  routeId = await addRoute(a.id, busId, [baniyas, wathba], { name: "Baniyas" });
  const onBus = await rider(a.id, baniyas, { name: `Aisha ${TAG}`, pickupPoint: "Villa 12" });
  await place(onBus);
  rides = await signIn(onBus);
  await place(await rider(a.id, baniyas, { name: NEIGHBOUR }));
  walks = await signIn(await pupil(a.id, `Zayd ${TAG}`, a.year));
  other = await signIn(await pupil(a.id, `Mona ${TAG}`, a.year));
}, 60_000);
afterAll(async () => {
  vi.useRealTimers();
  await dropLogins(users);
  await cleanSchools(a ? [a.id] : []);
}, 60_000);
beforeEach(() => clock("2027-10-10"));

const card = async (kid: Kid) => (await familyYears(kid.familyId)).find((y) => y.enrolmentId === kid.enrolmentId)!;
const window = async (kid: Kid, choice: Choice = {}) => (await askWindow(await card(kid), choice))!;
const send = (kid: Kid, fields: Record<string, string | string[]>, as = kid) => {
  auth.userId = as.userId;
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const one of [v].flat()) form.append(k, one);
  return askTransportAction(kid.enrolmentId, undefined, form);
};
const pin = (kid: Kid, lat: string, lng: string) => {
  auth.userId = kid.userId;
  const form = new FormData();
  form.set("lat", lat);
  form.set("lng", lng);
  return placePinAction(kid.enrolmentId, undefined, form);
};
const waitingFor = async (kid: Kid) =>
  (await transportRequests(a.id)).waiting.find((r) => r.enrolmentId === kid.enrolmentId)!;
/** The figure the coordinator's own Accept window holds for this request. */
async function acceptShows(kid: Kid): Promise<number> {
  const shown = await AcceptWindow({ request: await waitingFor(kid), closeHref: "/" });
  return (shown as unknown as { props: { children: { props: { difference: number } } } }).props.children.props
    .difference;
}
const takeBack = async (kid: Kid) => {
  auth.userId = kid.userId;
  return takeBackTransportAction(kid.enrolmentId, (await waitingFor(kid)).id);
};

describe("what a window says before it is sent", () => {
  it("a start: the area at its price, as the coordinator's Accept", async () => {
    const got = await window(walks, { areaId: wathba, months: String(from(NOV)) });
    expect(got.kinds).toEqual(["start"]);
    expect(got.sentence).toBe("If the school accepts, AED 1,900 is added to your fees: November to March.");
    expect(got.areas!.map((x) => x.label)).toContain("Al Wathba, AED 380 a month");
    expect(await send(walks, { kind: "start", areaId: wathba, months: String(from(NOV)), pickupPoint: "Villa 8", note: "" })).toMatchObject({ ok: true }); // prettier-ignore
    expect(await acceptShows(walks)).toBe(1900);
    expect((await window(walks)).kinds).toEqual(["start"]);
    const page = await familyTransport(await card(walks));
    expect(page).toMatchObject({ rides: false, bus: null, canAsk: false, waiting: true, canPin: true });
    expect(page.requests[0]).toMatchObject({ what: "Start transport: November to March", outcome: null });
    expect(await takeBack(walks)).toMatchObject({ ok: true });
    expect(await familyTransport(await card(walks))).toMatchObject({ canAsk: true, canPin: false });
    // not riding and nothing asked: no pin, whatever is posted
    expect(await pin(walks, "24.3", "54.6")).toMatchObject({ error: { code: "not_riding" } });
  });

  it("a skip: one month's fee comes off, as the coordinator's Accept", async () => {
    const got = await window(rides, { kind: "skip", month: [String(JAN)] });
    expect(got.sentence).toBe("If the school accepts, January’s AED 300 comes off your fees.");
    expect(got.chips!.map((c) => c.name)).toEqual(["Nov", "Dec", "Jan", "Feb", "Mar"]);
    expect(await send(rides, { kind: "skip", month: [String(JAN)], note: "We travel in January." })).toMatchObject({
      ok: true,
    });
    expect((await waitingFor(rides)).months).toBe(bits(JAN));
    expect(await acceptShows(rides)).toBe(-300);
    await takeBack(rides);
  });

  it("a stop: every month after the last one, as the coordinator's Accept", async () => {
    const got = await window(rides, { kind: "stop", months: String(from(DEC)) });
    expect(got.sentence).toBe("If the school accepts, AED 1,200 comes off your fees: December to March.");
    expect(got.options!.map((o) => o.label)).toContain("November 2027");
    expect(await send(rides, { kind: "stop", months: String(from(DEC)) })).toMatchObject({ ok: true });
    expect(await acceptShows(rides)).toBe(-1200);
    await takeBack(rides);
  });

  it("a stop says so when next year's transport stops with it", async () => {
    const id = await rider(a.id, baniyas, { name: `Again ${TAG}` });
    const kid = await signIn(id);
    const stop = async () => (await window(kid, { kind: "stop" })).sentence;
    expect(await stop()).not.toContain("Next year");
    await nextYear(id, a, { areaId: baniyas });
    expect(await stop()).toMatch(/comes off your fees: .+\. Next year’s transport stops too\.$/);
    expect((await window(kid, { kind: "skip" })).sentence).not.toContain("Next year");
  });

  it("offers no month that cannot change any more, and says what a choice is missing", async () => {
    clock("2027-11-05");
    expect((await window(rides, { kind: "skip" })).chips!.map((c) => c.name)).toEqual(["Dec", "Jan", "Feb", "Mar"]);
    expect((await window(rides, { kind: "stop" })).options!.map((o) => o.label)[0]).toBe("November 2027");
    expect((await window(rides, { kind: "skip" })).sentence).toContain("Choose a month");
    expect((await window(walks, { months: "0" })).options![0]!.label).toBe("November 2027");
  });

  it("shows the child's own bus, pin and months and nothing else of the bus", async () => {
    const got = await familyTransport(await card(rides));
    expect(got).toMatchObject({
      rides: true,
      bus: { number: "Bus 1", plate: `${TAG} 00001`, route: "Baniyas" },
      point: "Villa 12",
      months: "April to June, September to March",
      pin: null,
      canPin: true,
      canAsk: true,
    });
    expect((await busTrips(busId))[0]!.rows.map((r) => r.name)).toContain(NEIGHBOUR);
    expect(JSON.stringify(got)).not.toContain(NEIGHBOUR);
    expect(await pin(rides, "24.3", "54.6")).toMatchObject({ ok: true });
    expect((await familyTransport(await card(rides))).pin).toEqual({ lat: 24.3, lng: 54.6, verified: false });
    // the coordinator reads who did it, though a parent has no staff profile
    expect((await studentTransport(rides.enrolmentId))!.activity[0]).toMatchObject({
      summary: "Pick-up pin placed by the parent",
      by: "Parent",
    });
    // saved where it stands: the school's verification stays, and nothing is noted
    await db().update(enrolment).set({ pinVerifiedAt: new Date(), pinVerifiedBy: ADMIN.id }).where(eq(enrolment.id, rides.enrolmentId)); // prettier-ignore
    const noted = (await notesOf(rides.enrolmentId)).length;
    expect(await pin(rides, "24.3", "54.6")).toMatchObject({ ok: true });
    expect((await familyTransport(await card(rides))).pin).toMatchObject({ verified: true });
    expect(await notesOf(rides.enrolmentId)).toHaveLength(noted);
    expect(await pin(rides, "24.31", "54.6")).toMatchObject({ ok: true });
    expect((await familyTransport(await card(rides))).pin).toMatchObject({ verified: false });
  });
});

describe("what is refused", () => {
  it("another family's child and request, a session that is no family's", async () => {
    expect(await send(other, { kind: "start", areaId: wathba, months: String(from(NOV)), pickupPoint: "Gate" })).toMatchObject({ ok: true }); // prettier-ignore
    const theirs = await waitingFor(other);
    auth.userId = rides.userId;
    const form = new FormData();
    form.set("lat", "24");
    form.set("lng", "54");
    expect(await send(other, { kind: "stop", months: "1" }, rides)).toMatchObject({ error: { code: "not_found" } });
    expect(await placePinAction(other.enrolmentId, undefined, form)).toMatchObject({ error: { code: "not_found" } });
    for (const under of [other.enrolmentId, rides.enrolmentId])
      expect(await takeBackTransportAction(under, theirs.id)).toMatchObject({ error: { code: "not_found" } });
    expect(await familyTabs(rides, other.enrolmentId)).toBeNull();
    expect((await waitingFor(other)).outcome).toBeNull();

    for (const session of [null, ADMIN.id]) {
      auth.userId = session;
      await expect(askTransportAction(rides.enrolmentId, undefined, form)).rejects.toThrow("redirect:");
      await expect(takeBackTransportAction(other.enrolmentId, theirs.id)).rejects.toThrow("redirect:");
      await expect(placePinAction(rides.enrolmentId, undefined, form)).rejects.toThrow("redirect:");
    }
    auth.userId = other.userId;
    expect(await takeBackTransportAction(other.enrolmentId, theirs.id)).toMatchObject({ ok: true });
  });
});

describe("removing what a child who is leaving rides (gap 20)", () => {
  it("says when they leave, and goes through after that day", async () => {
    const bus2 = await addBus([a.id], { number: "Bus 9", plate: `${TAG} 00009` });
    const route2 = await addRoute(a.id, bus2, [baniyas, wathba], { name: "Second" });
    const id = await rider(a.id, baniyas, { name: `Last ${TAG}` });
    expect(code(await placeStudent(coordinator(a.id), { enrolmentId: id, routeId: route2, reason: undefined }))).toBe("ok"); // prettier-ignore
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, id));
    await changeStatus(ADMIN.id, { id, version: e!.version, status: "withdrawn", effectiveDate: "2027-10-20", reason: "Moving" }); // prettier-ignore
    const [r] = await db().select().from(busRoute).where(eq(busRoute.id, route2));
    const without = () =>
      saveRoute(coordinator(a.id), {
        routeId: route2,
        busId: bus2,
        name: r!.name,
        trip: r!.trip,
        areaIds: [wathba],
        seen: routeStamp(r!, [baniyas, wathba]),
        reason: undefined,
      });
    const says = (what: string) => ({
      ok: false,
      error: { message: `Last ${TAG} leaves on 20 Oct 2027. Remove ${what} after that day.` },
    });
    expect(await removeRoute(coordinator(a.id), { routeId: route2 })).toMatchObject(says("the route"));
    expect(await without()).toMatchObject(says("the area"));
    expect(await removeBus(coordinator(a.id), bus2)).toMatchObject(says("the bus"));
    clock("2027-10-21");
    expect(code(await removeRoute(coordinator(a.id), { routeId: route2 }))).toBe("ok");
  });
});

describe("a child withdrawn with a date to come (gap 20)", () => {
  let gone: Kid;
  beforeAll(async () => {
    clock("2027-10-10");
    const id = await rider(a.id, baniyas, { name: `Leaver ${TAG}`, pickupPoint: "Villa 30" });
    await place(id);
    gone = await signIn(id);
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, id));
    const out = await changeStatus(ADMIN.id, { id, version: e!.version, status: "withdrawn", effectiveDate: "2027-10-20", reason: "Moving" }); // prettier-ignore
    expect(out).toMatchObject({ ok: true });
  });

  const listed = async () => ({
    printed: (await busTrips(busId))[0]!.rows.some((r) => r.enrolmentId === gone.enrolmentId),
    seats: (await seatCounts([busId])).trip(busId, 1),
    coordinator: (await transportStudents(a.id)).some((c) => c.id === gone.enrolmentId),
    parent: (await familyYears(gone.familyId)).filter((y) => y.live).length > 0,
  });

  it("is on the lists, the seats and the map to that day, and gone after it", async () => {
    for (const day of ["2027-10-12", "2027-10-20"]) {
      clock(day);
      expect(await listed()).toEqual({ printed: true, seats: 3, coordinator: true, parent: true });
      const page = await familyTransport(await card(gone));
      expect(page.bus?.number).toBe("Bus 1");
      expect(page.map?.hours).toBe("The map works from 6:15 to 7:45 and from 13:30 to 15:15.");
      // nothing new can be asked or saved
      expect(page).toMatchObject({ rides: true, canAsk: false, canPin: false });
      expect((await studentTransport(gone.enrolmentId))!.uses).toBe(true);
    }
    clock("2027-10-21");
    expect(await listed()).toEqual({ printed: false, seats: 2, coordinator: false, parent: false });
    // gone: no tab to open the page by, and no action
    expect(await familyTabs(gone, gone.enrolmentId)).toBeNull();
    auth.userId = gone.userId;
    // the login stays while fees are owed; the child's actions do not
    expect(await askTransportAction(gone.enrolmentId, undefined, new FormData())).toMatchObject({
      error: { code: "left" },
    });
  });

  it("stays refused for every save", async () => {
    clock("2027-10-12");
    const [student_] = (await transportStudents(a.id)).filter((c) => c.id === gone.enrolmentId);
    const was = student_!.place!;
    const saved = await savePlace(coordinator(a.id), {
      enrolmentId: gone.enrolmentId,
      routeId: null,
      number: undefined,
      reason: undefined,
      seen: placeStamp(was, (await tripOrder(was)).number), // the right stamp: the status refuses it
    });
    expect(saved).toMatchObject({ ok: false });
    expect((await transportStudents(a.id)).find((c) => c.id === gone.enrolmentId)!.place).not.toBeNull();
    expect(await placeStudent(coordinator(a.id), { enrolmentId: gone.enrolmentId, routeId, reason: undefined })).toMatchObject({ ok: false }); // prettier-ignore
    auth.userId = gone.userId;
    expect(await askTransportAction(gone.enrolmentId, undefined, new FormData())).toMatchObject({ ok: false });
  });
});
