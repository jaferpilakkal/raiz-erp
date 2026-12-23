import "./setup";
import { asc, eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { familyYears } from "@/lib/db/family/children";
import { familyTransport } from "@/lib/db/family/transport";
import { bus, busCrew, busCrewTurn, busPosition, enrolment, institution } from "@/lib/db/schema";
import { busRecord } from "@/lib/db/transport/buses";
import { lastPosition, liveMap } from "@/lib/db/transport/positions";
import { newPhoneCode, hashPhoneCode } from "@/lib/workflows/transport/phone";
import { placeStamp, placeStudent, savePlace } from "@/lib/workflows/transport/places";
import { placesOf, tripOrder } from "@/lib/db/transport/places";
import { deleteOldPositions, keepPosition } from "@/lib/workflows/transport/positions";
import { cleanBooks, testBooks } from "./books";
import { OFFICER } from "./forms";
import { familyOf } from "./family";
import {
  addBus,
  addRoute,
  ALL_MONTHS,
  cleanRiders,
  cleanSchools,
  coordinator,
  rider,
  school,
  type School,
} from "./riders";
import { authUserFor } from "./users";

// Stage 3 tasks 8.1 to 8.3: the bus's phone, what it may send, and what the live map shows of it.

const { POST, GET } = await import("@/app/api/bus-position/route");

let a: string;
let b: string;
let shared: string; // used by a and b
let ofB: string; // b's alone
let driver: string;
const ADDRESS = `test-${Date.now()}`;

beforeAll(async () => {
  [a, b] = [(await testBooks("TPA", null)).id, (await testBooks("TPB", null)).id];
  shared = await addBus([a, b]);
  ofB = await addBus([b], { number: "Bus 2" });
  const [crew] = await db()
    .insert(busCrew)
    .values({ role: "driver", fullName: "Salim Example", mobile: "+971500000207" })
    .returning({ id: busCrew.id });
  driver = crew!.id;
  await db().insert(busCrewTurn).values({ busId: shared, crewId: driver, role: "driver", fromDay: "2027-04-01" });
});

// the limits' counters are by the minute and by address: each test starts its own
let caller = 0;
beforeEach(() => void (caller += 1));
afterAll(async () => {
  const at = [a, b].filter(Boolean);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // never deleted by the app
    await tx.delete(busCrewTurn).where(eq(busCrewTurn.crewId, driver));
    await tx.delete(busCrew).where(eq(busCrew.id, driver));
  });
  await cleanRiders(at);
  await cleanBooks(at);
});

const officer = (id: string) => authUserFor(OFFICER, "admission_officer", id);
const codeFor = async (busId: string, at = a) => {
  const made = await newPhoneCode(coordinator(at), busId);
  if (!made.ok) throw new Error(made.error.code);
  return made.code;
};

const now = () => Math.floor(Date.now() / 1000);
const message = (id: string, over: Record<string, string> = {}) =>
  new URLSearchParams({ id, lat: "24.3005", lon: "54.645", timestamp: String(now()), ...over }).toString();
const request = (body: string, address = `${ADDRESS}-${caller}`, query = "") =>
  new NextRequest(`http://localhost/api/bus-position${query}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": address },
    body,
  });
const send = (body: string, address?: string) => POST(request(body, address));
const answerOf = async (r: Response) => [r.status, await r.text(), r.headers.get("set-cookie")];
const kept = (busId: string) =>
  db().select().from(busPosition).where(eq(busPosition.busId, busId)).orderBy(asc(busPosition.at));

describe("the bus's phone (8.1)", () => {
  it("is one for a shared bus, either coordinator's to make; nobody else's", async () => {
    expect(await newPhoneCode(officer(a), shared)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await newPhoneCode(coordinator(a), ofB)).toMatchObject({ ok: false, error: { code: "not_found" } });
    const first = await codeFor(shared, a);
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    const second = await codeFor(shared, b);
    expect(second).not.toBe(first);

    expect((await send(message(first))).status).toBe(404); // the old one ended with the new
    expect((await send(message(second))).status).toBe(200);
  });

  it("keeps the code nowhere: only its hash, on the bus and in the audit log", async () => {
    const code = await codeFor(shared);
    const [row] = await db().select().from(bus).where(eq(bus.id, shared));
    expect(row!.phoneCodeHash).toBe(hashPhoneCode(code));
    const found = async (text: string) =>
      (await db().execute(sql`select 1 from change_log where to_jsonb(change_log)::text like ${`%${text}%`}`)).length +
      (await db().execute(sql`select 1 from bus where to_jsonb(bus)::text like ${`%${text}%`}`)).length;
    expect(await found(code)).toBe(0);
    expect(await found(hashPhoneCode(code))).toBeGreaterThan(0);
    // and the record that goes to the browser carries neither
    const record = await busRecord(shared);
    expect(record).toMatchObject({ registered: true });
    expect(JSON.stringify(record)).not.toContain(hashPhoneCode(code));
  });
});

describe("POST and GET /api/bus-position (8.2)", () => {
  let code: string;
  beforeAll(async () => {
    code = await codeFor(shared);
  });

  it("takes a form, a query string and JSON, with no session and no cookie", async () => {
    await db().delete(busPosition).where(eq(busPosition.busId, shared));
    const at = now();
    expect(await answerOf(await send(message(code, { timestamp: String(at - 30) })))).toEqual([200, "", null]);
    const query = `?${message(code, { timestamp: String(at - 20), lat: "24.31" })}`;
    expect((await GET(new NextRequest(`http://localhost/api/bus-position${query}`))).status).toBe(200);
    expect((await POST(request("", undefined, `?${message(code, { timestamp: String(at - 10) })}`))).status).toBe(200);
    const json = new NextRequest("http://localhost/api/bus-position", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        device_id: code,
        location: { timestamp: new Date(at * 1000).toISOString(), coords: { latitude: 24.32, longitude: 54.65 } },
      }),
    });
    expect((await POST(json)).status).toBe(200);
    expect((await kept(shared)).map((p) => p.lat)).toEqual([24.3005, 24.31, 24.3005, 24.32]);
  });

  it("gives the same answer to an unknown code, a malformed message, an oversized one and a removed bus", async () => {
    const gone = await addBus([a], { number: "Bus 3" });
    const itsCode = await codeFor(gone);
    await db().update(bus).set({ removedAt: new Date(), removedBy: OFFICER }).where(eq(bus.id, gone));
    const answers = [
      await send(message("0".repeat(32))),
      await send(message(itsCode)),
      await send(message(code, { lat: "91" })),
      await send("nothing of use"),
      await send(message(code, { pad: "x".repeat(5000) })),
    ];
    for (const r of answers) expect(await answerOf(r)).toEqual([404, "", null]);
    expect(await kept(gone)).toEqual([]);
  });

  it("takes what it will not keep, so that the phone's queue moves on", async () => {
    await db().delete(busPosition).where(eq(busPosition.busId, shared));
    for (const over of [{ timestamp: String(now() + 600) }, { timestamp: String(now() - 31 * 86_400) }])
      expect((await send(message(code, over))).status).toBe(200);
    expect(await kept(shared)).toEqual([]);
  });

  it("keeps a position sent late without letting it replace the latest, and one sent twice once", async () => {
    await db().delete(busPosition).where(eq(busPosition.busId, shared));
    const at = now();
    const latest = message(code, { timestamp: String(at), lat: "24.4" });
    await send(latest);
    await send(message(code, { timestamp: String(at - 3600), lat: "24.1" }));
    await send(latest);
    expect((await kept(shared)).map((p) => p.lat)).toEqual([24.1, 24.4]);
    expect((await lastPosition(shared))!.lat).toBe(24.4);
  });

  it("stops a bus past its allowance and an address past its own, and no stranger uses up a bus's", async () => {
    const spent = (scope: string, who: string, hits: number) =>
      db().execute(sql`
        insert into rate_limit (key, window_start, hits)
        values (${scope} || ':' || left(encode(sha256(convert_to(${who}, 'UTF8')), 'hex'), 32), now(), ${hits})
        on conflict (key) do update set hits = ${hits}, window_start = now()`);
    // guesses from a stranger, each its own code, count against no bus
    for (let i = 0; i < 3; i++) await send(message(`guess-${i}`), "stranger");
    expect((await send(message(code))).status).toBe(200);
    const [{ hits }] = await db().execute<{ hits: number }>(sql`
      select hits from rate_limit
      where key = 'position-bus:' || left(encode(sha256(convert_to(${hashPhoneCode(code)}, 'UTF8')), 'hex'), 32)`);
    expect(hits).toBeLessThan(20);

    await spent("position-address", "stranger", 1200);
    expect((await send(message(code), "stranger")).status).toBe(429);
    expect((await send(message(code))).status).toBe(200); // from its own address the bus goes on
    await spent("position-bus", hashPhoneCode(code), 600);
    expect((await send(message(code))).status).toBe(429);
  });
});

describe("kept 30 days (8.2)", () => {
  it("deletes what is older, however many there are, and keeps the rest", async () => {
    await db().delete(busPosition).where(eq(busPosition.busId, shared));
    const daysAgo = (days: number, seconds = 0) => new Date(Date.now() - days * 86_400_000 - seconds * 1000);
    for (const at of [daysAgo(31), daysAgo(31, 1), daysAgo(40), daysAgo(29), daysAgo(0)])
      await keepPosition(shared, { at, lat: 24, lng: 54 });
    await deleteOldPositions(2); // two at a time: it goes round until none is left
    expect((await kept(shared)).length).toBe(2);
  });
});

describe("the live map (8.3)", () => {
  it("has every bus the institution uses with its last position, and no other institution's own", async () => {
    await db().delete(busPosition).where(eq(busPosition.busId, shared));
    await keepPosition(shared, { at: new Date(), lat: 24.3, lng: 54.6 });
    const mine = await liveMap(a);
    expect(mine.buses.map((x) => x.id)).toEqual([shared]); // neither b's own bus nor a's removed one
    expect(mine.buses[0]).toMatchObject({ driver: "Salim Example", registered: true, last: { lat: 24.3, lng: 54.6 } });
    expect(JSON.stringify(mine)).not.toContain("phoneCodeHash");
    expect(mine.school).toBeNull();
    expect((await liveMap(b)).buses.map((x) => x.id)).toEqual([shared, ofB]);
  });
});

describe("what a parent sees of the bus (stage 4, task 7.3)", () => {
  let s: School;
  let child: string;
  let route7: string;
  let ridden: string;
  let another: string;
  const at = (time: string) => new Date(`2027-10-10T${time}:00+04:00`);
  const moved = (busId: string, time: string, lat: number) =>
    db()
      .insert(busPosition)
      .values({ busId, at: at(time), lat, lng: 54.6 });
  /** A child of Bus 7 placed today, billed for these months. */
  const onBus7 = async (ticks?: number) => {
    const id = await rider(s.id, s.areas.Baniyas!, { ticks });
    const placed = await placeStudent(coordinator(s.id), { enrolmentId: id, routeId: route7, reason: undefined });
    expect(placed.ok).toBe(true);
    return id;
  };
  const page = async (time: string, id = child) => {
    vi.setSystemTime(at(time));
    const [e] = await db().select({ studentId: enrolment.studentId }).from(enrolment).where(eq(enrolment.id, id));
    const years = await familyYears(await familyOf(e!.studentId));
    return familyTransport(
      years.find((y) => y.enrolmentId === id)!,
      at(time),
    );
  };

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: at("08:00") });
    s = await school("S4M");
    await db().update(institution).set({ mapLat: 24.4, mapLng: 54.4 }).where(eq(institution.id, s.id));
    const times = { morningFrom: "06:15", morningTo: "07:45", afternoonFrom: "13:30", afternoonTo: "15:15" };
    ridden = await addBus([s.id], { number: "Bus 7", ...times });
    another = await addBus([s.id], { number: "Bus 8", ...times });
    route7 = await addRoute(s.id, ridden, [s.areas.Baniyas!]);
    child = await onBus7();
    await moved(another, "14:01", 25.111);
    await moved(ridden, "14:01", 24.222);
  }, 60_000);
  afterAll(async () => {
    vi.useRealTimers();
    await cleanSchools(s ? [s.id] : []);
  }, 60_000);

  it("is the child's own bus, its last position and the school, in the trip's times", async () => {
    const got = await page("14:02");
    expect(got.map).toEqual({
      hours: "The map works from 6:15 to 7:45 and from 13:30 to 15:15.",
      live: {
        school: { lat: 24.4, lng: 54.4, label: "School" },
        bus: { lat: 24.222, lng: 54.6, label: "Bus 7" },
        said: "Bus 7 at 14:01.",
      },
    });
    expect(JSON.stringify(got)).not.toContain("25.111");
  });

  it("sends no position outside them, not even an old one", async () => {
    for (const time of ["05:00", "12:00", "15:16", "22:00"]) {
      const got = await page(time);
      expect(got.map).toEqual({ hours: "The map works from 6:15 to 7:45 and from 13:30 to 15:15.", live: null });
      expect(JSON.stringify(got)).not.toContain("24.222");
    }
  });

  it("says No position right now once the last is more than five minutes old, and does not send it", async () => {
    expect((await page("14:06")).map!.live!.said).toBe("Bus 7 at 14:01.");
    const got = await page("14:07");
    expect(got.map!.live).toMatchObject({ bus: null, said: "No position right now." });
    expect(JSON.stringify(got)).not.toContain("24.222");
  });

  it("shows no map in a month the child does not ride, though the seat is kept", async () => {
    const got = await page("14:02", await onBus7(ALL_MONTHS & ~(1 << 6))); // skips October
    expect(got.bus?.number).toBe("Bus 7");
    expect(got.map).toBeNull();
  });

  it("shows no map before the day a seat starts", async () => {
    const got = await page("14:02", await onBus7(ALL_MONTHS & ~0b1111111)); // billed from November
    expect(got.bus?.number).toBe("Bus 7");
    expect(got.map).toBeNull();
  });

  it("shows the bus of today alone once a child has moved", async () => {
    vi.setSystemTime(at("14:02"));
    const route8 = await addRoute(s.id, another, [s.areas.Baniyas!]);
    const [own] = await placesOf([child]);
    const movedOver = await savePlace(coordinator(s.id), {
      enrolmentId: child,
      routeId: route8,
      number: undefined,
      reason: undefined,
      seen: placeStamp(own!, (await tripOrder(own!)).number),
    });
    expect(movedOver).toMatchObject({ ok: true });
    const got = await page("14:02");
    expect(got.map!.live!.bus).toEqual({ lat: 25.111, lng: 54.6, label: "Bus 8" });
    expect(JSON.stringify(got)).not.toContain("24.222");
  });
});
