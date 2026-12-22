import "./setup";
import { and, eq, inArray, sql } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { area, bus, busCrew, busCrewTurn, busInstitution, busRoute, busRouteArea } from "@/lib/db/schema";
import { busList, busRecord, turnsOf } from "@/lib/db/transport/buses";
import { withActor } from "@/lib/db/with-actor";
import { busStamp, crewStamp, timesStamp } from "@/lib/workflows/transport/buses";
import { routeList } from "@/lib/db/transport/routes";
import { studentTransport } from "@/lib/db/transport/student";
import { placeStamp, placeStudent, savePlace } from "@/lib/workflows/transport/places";
import { cleanBooks, SUPER, testBooks, type TestBooks } from "./books";
import { OFFICER } from "./forms";
import { cleanStaff, insertStaff, staffValues } from "./staff";
import { addRoute, cleanPlaces, rider } from "./riders";
import { authUserFor, rolesFor } from "./users";

// Stage 3 tasks 1.4 and 1.5: buses, their crew and their files (R5, R6; gaps 8, 12, 13). Storage is a map and the
// session stubbed; the actions, the route, the workflows and the database are real.
const store = vi.hoisted(() => new Map<string, Buffer>());
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/documents/read", async (real) => ({
  ...(await real<typeof import("@/lib/documents/read")>()),
  signedUrl: async (bucket: string, path: string | null) => path && `https://files.test/${bucket}/${path}`,
}));
vi.mock("@/lib/auth/supabase", () => ({
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, bytes: Buffer) => {
          store.set(`${bucket}/${path}`, Buffer.from(bytes));
          return { error: null };
        },
        remove: async (paths: string[]) => {
          for (const p of paths) store.delete(`${bucket}/${p}`);
          return { error: null };
        },
      }),
    },
  }),
}));
const { addBusAction, removeBusAction, saveBusAction, saveCrewAction, saveTripTimesAction } =
  await import("@/lib/actions/transport");
const { addRouteAction } = await import("@/lib/actions/bus-routes");
const { unlockAction } = await import("@/lib/actions/unlock");
const files = await import("@/app/api/transport-files/[kind]/[id]/route");

let a: TestBooks;
let b: TestBooks;
let pdf: Buffer;
let jpg: Buffer;
const run = String(Date.now() % 1e7);
let made = 0;
const newPlate = () => `TB ${run} ${++made}`;
const mobile = () => `5${run.padStart(4, "0").slice(-4)}${String(++made).padStart(4, "0")}`;
const day = (days: number) => new Date(Date.parse(today()) + days * 864e5).toISOString().slice(0, 10);
const PLATE_SENTENCE =
  "This plate is in Raiz already. Ask the coordinator of the other institution to add your institution to that bus.";

beforeAll(async () => {
  [a, b] = [await testBooks("TBA", null), await testBooks("TBB", null)];
  const doc = await PDFDocument.create();
  doc.addPage();
  pdf = Buffer.from(await doc.save());
  jpg = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#808080" } })
    .jpeg()
    .toBuffer();
});
afterAll(async () => {
  const at = [a?.id, b?.id].filter((id) => id !== undefined);
  if (!at.length) return;
  await cleanPlaces(at);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // nothing of a bus is ever deleted
    const ids = (
      await tx
        .select({ id: busInstitution.busId })
        .from(busInstitution)
        .where(inArray(busInstitution.institutionId, at))
    ).map((r) => r.id);
    if (!ids.length) return;
    const crew = (
      await tx.select({ id: busCrewTurn.crewId }).from(busCrewTurn).where(inArray(busCrewTurn.busId, ids))
    ).map((r) => r.id);
    const routes = tx.select({ id: busRoute.id }).from(busRoute).where(inArray(busRoute.busId, ids));
    await tx.delete(busRouteArea).where(inArray(busRouteArea.routeId, routes));
    await tx.delete(busRoute).where(inArray(busRoute.busId, ids));
    await tx.delete(busCrewTurn).where(inArray(busCrewTurn.busId, ids));
    if (crew.length) await tx.delete(busCrew).where(inArray(busCrew.id, crew));
    await tx.delete(busInstitution).where(inArray(busInstitution.busId, ids));
    await tx.delete(bus).where(inArray(bus.id, ids));
  });
  await cleanStaff(at);
  await cleanBooks(at);
});

const signIn = (role: Role, ...at: string[]) => {
  session.user = { id: OFFICER, ...rolesFor(role, at), isActive: true, institutionIds: at, fullName: "Test", email: null, employmentId: null } satisfies SessionUser; // prettier-ignore
};
const keeper = (...at: TestBooks[]) => signIn("transport_coordinator", ...at.map((i) => i.id));

type Over = Partial<Record<"number" | "plate" | "seats" | "driverName" | "driverMobile" | "supervisorName" | "supervisorMobile", string>> & { at?: TestBooks[] }; // prettier-ignore
const busForm = ({ at = [a], ...over }: Over = {}) => {
  const f = new FormData();
  const fields = {
    number: "Bus 1",
    plate: newPlate(),
    seats: "22",
    driverName: "Rashid Example",
    driverMobile: mobile(),
    supervisorName: "Fatima Example",
    supervisorMobile: mobile(),
    ...over,
  };
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  for (const i of at) f.append("institutionIds", i.id);
  return f;
};
/** The bus added last with this plate, its id. */
const idOf = async (plate: string) =>
  (await db().select({ id: bus.id }).from(bus).where(eq(bus.plate, plate)))[0]?.id as string;
async function added(over: Over = {}) {
  const f = busForm(over);
  expect(await addBusAction(undefined, f)).toEqual({ ok: true });
  return idOf(f.get("plate") as string);
}
const record = async (id: string) => (await busRecord(id))!;
const refused = (r: unknown, code: string) => expect(r).toMatchObject({ ok: false, error: { code } });

/** The Bus record's form as the page shows it now. */
async function busFields(id: string, over: { number?: string; plate?: string; seats?: string; at?: string[] } = {}) {
  const now = await record(id);
  const ids = now.institutions.map((i) => i.id);
  const f = new FormData();
  f.set("seen", busStamp(now, ids));
  f.set("number", over.number ?? now.number);
  f.set("plate", over.plate ?? now.plate);
  f.set("seats", over.seats ?? String(now.seats));
  for (const i of over.at ?? ids) f.append("institutionIds", i);
  return f;
}
async function crewFields(
  id: string,
  role: "driver" | "supervisor",
  over: { change?: "correct" | "new"; from?: string; name?: string; mobile?: string } = {},
) {
  const now = (await record(id))[role].now!;
  const f = new FormData();
  f.set("seen", crewStamp(now.turnId, now.crew));
  f.set("change", over.change ?? "correct");
  f.set("from", over.from ?? "");
  f.set("name", over.name ?? now.crew.fullName);
  f.set("mobile", over.mobile ?? now.crew.mobile);
  return f;
}
const attach = (f: FormData, name: string, bytes: Buffer, file: string) => {
  f.set(name, new File([new Uint8Array(bytes)], file));
  return f;
};
/** As if the running turns began ten days ago, so a new one can start after. */
const backdate = (busId: string) =>
  withActor(SUPER, "test", (tx) =>
    tx
      .update(busCrewTurn)
      .set({ fromDay: day(-10) })
      .where(eq(busCrewTurn.busId, busId)),
  );
const route = (busId: string, at: TestBooks) =>
  withActor(SUPER, "test", (tx) =>
    tx.insert(busRoute).values({ institutionId: at.id, busId, name: `R ${run} ${++made}`, addedBy: SUPER }),
  );
const get = (kind: string, id: string) => files.GET(new Request("http://x"), { params: Promise.resolve({ kind, id }) });

describe("R5: adding a bus", () => {
  it("is one record for both institutions, with its driver and supervisor from today", async () => {
    keeper(a);
    const plate = newPlate();
    const id = await added({ at: [a, b], plate, number: "Bus 7", seats: "30" });
    for (const i of [a, b])
      expect((await busList(i.id)).filter((r) => r.id === id)).toMatchObject([
        { number: "Bus 7", plate, seats: 30, driver: "Rashid Example", supervisor: "Fatima Example", routes: [] },
      ]);
    expect((await turnsOf([id])).map((t) => [t.role, t.fromDay, t.untilDay]).sort()).toEqual([
      ["driver", today(), null],
      ["supervisor", today(), null],
    ]);
  });

  it("is refused to whoever keeps transport at none of the institutions chosen, and needs one", async () => {
    keeper(b);
    refused(await addBusAction(undefined, busForm({ at: [a] })), "not_found");
    signIn("admission_officer", a.id);
    refused(await addBusAction(undefined, busForm()), "not_found");
    keeper(a);
    refused(await addBusAction(undefined, busForm({ at: [] })), "invalid");
    refused(await addBusAction(undefined, busForm({ seats: "0" })), "invalid");
  });

  it("refuses a plate twice: another's bus shows and joins nothing, one of the actor's own is named", async () => {
    keeper(a);
    const plate = newPlate();
    const id = await added({ plate, number: "Bus 3" });
    refused(await addBusAction(undefined, busForm({ plate })), "plate_taken");
    expect(await addBusAction(undefined, busForm({ plate }))).toMatchObject({
      error: { message: "This plate is already on Bus 3." },
    });
    keeper(b);
    const typed = plate.replaceAll(" ", "").toLowerCase();
    expect(await addBusAction(undefined, busForm({ at: [b], plate: typed }))).toEqual({
      ok: false,
      error: { code: "plate_taken", message: PLATE_SENTENCE },
    });
    expect((await record(id)).institutions.map((i) => i.id)).toEqual([a.id]);
  });

  it("takes one of two coordinators who add a plate at once", async () => {
    const plate = newPlate();
    const sessions = [a, b].map((i) => ({ at: i, form: busForm({ at: [i], plate }) }));
    // each call reads the session as it starts
    const calls = sessions.map(({ at, form }) => {
      keeper(at);
      return addBusAction(undefined, form);
    });
    const results = await Promise.all(calls);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ error: { message: PLATE_SENTENCE } });
    expect(await db().select().from(bus).where(eq(bus.plate, plate))).toHaveLength(1);
  });
});

describe("R6: the Bus record", () => {
  it("is refused to the other institution until the bus is theirs, and a stale form is refused", async () => {
    keeper(a);
    const id = await added();
    keeper(b);
    refused(await saveBusAction(id, await busFields(id, { at: [a.id, b.id] })), "not_found");
    refused(await unlockAction("bus", "bus", id), "not_found");
    refused(await removeBusAction(id), "not_found");
    keeper(a);
    expect(await unlockAction("bus", "bus", id)).toEqual({ ok: true });
    const old = await busFields(id, { seats: "25" });
    expect(await saveBusAction(id, await busFields(id, { number: "Bus 9", at: [a.id, b.id] }))).toEqual({ ok: true });
    refused(await saveBusAction(id, old), "stale");
    expect(await record(id)).toMatchObject({ number: "Bus 9", seats: 22 });
    keeper(b);
    expect(await unlockAction("bus", "driver", id)).toEqual({ ok: true });
  });

  it("keeps an institution while it has a route on the bus, keeps one at least, and takes it on again", async () => {
    keeper(a);
    const id = await added({ at: [a, b] });
    await route(id, b);
    refused(await saveBusAction(id, await busFields(id, { at: [a.id] })), "has_route");
    refused(await saveBusAction(id, await busFields(id, { at: [] })), "invalid");
    expect(await saveBusAction(id, await busFields(id, { at: [b.id] }))).toEqual({ ok: true });
    keeper(b);
    expect((await record(id)).institutions.map((i) => i.id)).toEqual([b.id]);
    expect(await saveBusAction(id, await busFields(id, { at: [a.id, b.id] }))).toEqual({ ok: true });
    expect(await db().select().from(busInstitution).where(eq(busInstitution.busId, id))).toHaveLength(2);
  });

  it("refuses a plate another bus has", async () => {
    keeper(a);
    const plate = newPlate();
    await added({ plate });
    const id = await added();
    refused(await saveBusAction(id, await busFields(id, { plate })), "plate_taken");
  });

  it("saves trip times, both of a trip or neither", async () => {
    keeper(a);
    const id = await added();
    const times = async (morningFrom: string, morningTo: string) => {
      const f = new FormData();
      f.set("seen", timesStamp(await record(id)));
      f.set("morningFrom", morningFrom);
      f.set("morningTo", morningTo);
      f.set("afternoonFrom", "");
      f.set("afternoonTo", "");
      return f;
    };
    refused(await saveTripTimesAction(id, await times("06:15", "")), "invalid");
    refused(await saveTripTimesAction(id, await times("07:45", "06:15")), "invalid");
    const old = await times("06:00", "07:00");
    expect(await saveTripTimesAction(id, await times("06:15", "07:45"))).toEqual({ ok: true });
    refused(await saveTripTimesAction(id, old), "stale");
    expect(await record(id)).toMatchObject({ morningFrom: "06:15:00", morningTo: "07:45:00", afternoonFrom: null });
  });
});

describe("R6: driver and supervisor (gap 8)", () => {
  it("corrects the same person, papers kept", async () => {
    keeper(a);
    const id = await added();
    const first = (await record(id)).driver.now!;
    const f = attach(await crewFields(id, "driver", { name: "Rasheed Example" }), "licence", pdf, "licence.pdf");
    expect(await saveCrewAction(id, "driver", f)).toEqual({ ok: true });
    expect((await record(id)).driver).toMatchObject({
      now: {
        turnId: first.turnId,
        crew: { id: first.crew.id, fullName: "Rasheed Example", licenceName: "licence.pdf" },
      },
      earlier: [],
    });
  });

  it("starts a new one with no papers, and the old one ends the day before", async () => {
    keeper(a);
    const id = await added();
    await backdate(id);
    const f = attach(await crewFields(id, "driver"), "emiratesId", pdf, "eid.pdf");
    expect(await saveCrewAction(id, "driver", f)).toEqual({ ok: true });
    const old = await crewFields(id, "driver");
    const next = { change: "new", name: "Imtiaz Example", mobile: mobile() } as const;
    refused(await saveCrewAction(id, "driver", await crewFields(id, "driver", next)), "invalid"); // no day
    refused(
      await saveCrewAction(id, "driver", await crewFields(id, "driver", { ...next, from: day(1) })),
      "future_day",
    );
    refused(
      await saveCrewAction(id, "driver", await crewFields(id, "driver", { ...next, from: day(-10) })),
      "too_early",
    );
    refused(
      await saveCrewAction(id, "driver", await crewFields(id, "driver", { change: "new", from: today() })),
      "same_person",
    );
    expect(await saveCrewAction(id, "driver", await crewFields(id, "driver", { ...next, from: day(-2) }))).toEqual({ ok: true }); // prettier-ignore
    const { driver } = await record(id);
    expect(driver.now).toMatchObject({ fromDay: day(-2), crew: { fullName: "Imtiaz Example", emiratesIdPath: null } });
    expect(driver.earlier).toMatchObject([
      { untilDay: day(-3), crew: { fullName: "Rashid Example", emiratesIdName: "eid.pdf" } },
    ]);
    const stored = store.size;
    refused(await saveCrewAction(id, "driver", attach(old, "licence", pdf, "late.pdf")), "stale");
    expect(store.size).toBe(stored);
  });

  it("is one record on every bus of the actor's by role, name and mobile, and nobody else's", async () => {
    keeper(a);
    const phone = mobile();
    const one = await added({ driverName: "Joseph Example", driverMobile: phone });
    const two = await added({ driverName: " joseph   EXAMPLE ", driverMobile: phone });
    const other = await added({ driverName: "Joseph Example", driverMobile: mobile() });
    keeper(b);
    const theirs = await added({ at: [b], driverName: "Joseph Example", driverMobile: phone });
    const driver = async (id: string) => (await record(id)).driver.now!.crew.id;
    expect(await driver(two)).toBe(await driver(one));
    expect(await driver(other)).not.toBe(await driver(one));
    expect(await driver(theirs)).not.toBe(await driver(one));
  });

  it("never gives an institution a driver it had earlier, whom the other keeps since with new papers", async () => {
    keeper(a, b);
    const phone = mobile();
    const who = { driverName: "Salim Example", driverMobile: phone };
    const shared = await added({ ...who, at: [a, b] });
    await backdate(shared);
    const own = await added({ ...who, at: [b] });
    const next = { change: "new", from: day(-2), name: "Imtiaz Example", mobile: mobile() } as const;
    expect(await saveCrewAction(shared, "driver", await crewFields(shared, "driver", next))).toEqual({ ok: true });
    keeper(b);
    const paper = attach(await crewFields(own, "driver"), "licence", pdf, "licence.pdf");
    expect(await saveCrewAction(own, "driver", paper)).toEqual({ ok: true });
    keeper(a);
    const again = await added(who);
    const theirs = (await record(own)).driver.now!.crew;
    expect((await record(again)).driver.now!.crew).toMatchObject({ licencePath: null });
    expect((await record(again)).driver.now!.crew.id).not.toBe(theirs.id);
  });

  it("holds one driver for two saves through two buses, and refuses a correction into another one", async () => {
    keeper(a);
    const who = { driverName: "Joseph Example", driverMobile: mobile() };
    const [one, two] = [await added(who), await added(who)];
    const forms = [
      await crewFields(one, "driver", { mobile: mobile() }),
      await crewFields(two, "driver", { name: "Joseph Sample" }),
    ];
    const both = await Promise.all([saveCrewAction(one, "driver", forms[0]!), saveCrewAction(two, "driver", forms[1]!)]); // prettier-ignore
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    refused(both.find((r) => !r.ok), "stale"); // prettier-ignore
    const known = (await record(one)).driver.now!.crew;
    const other = await added();
    refused(
      await saveCrewAction(
        other,
        "driver",
        await crewFields(other, "driver", { name: known.fullName, mobile: known.mobile.replace("+971", "") }),
      ),
      "known",
    );
  });

  it("never leaves a route on a bus whose institution is taken off at the same moment", async () => {
    keeper(a, b);
    for (let i = 0; i < 3; i++) {
      const id = await added({ at: [a, b] });
      const [{ id: areaId }] = await db().select({ id: area.id }).from(area).where(eq(area.institutionId, b.id)).limit(1); // prettier-ignore
      const f = new FormData();
      for (const [k, v] of Object.entries({ name: crypto.randomUUID(), busId: id, areaIds: areaId, trip: "1" })) f.set(k, v); // prettier-ignore
      const off = await busFields(id, { at: [a.id] });
      const [taken, route] = await Promise.all([saveBusAction(id, off), addRouteAction(b.id, undefined, f)]);
      expect([taken.ok, route.ok].filter(Boolean)).toHaveLength(1);
    }
  });

  it("ties the school's own employee by a mobile only one of them has, and never shows it", async () => {
    const own = mobile();
    const shared = mobile();
    const elsewhere = mobile();
    const employ = (institutionId: string, fullName: string, m: string) =>
      withActor(SUPER, "test", async (tx) => insertStaff(tx, await staffValues(institutionId, { fullName, mobile: `+971${m}` }))); // prettier-ignore
    await employ(a.id, "Huda Example", own);
    await employ(a.id, "Leena Example", shared);
    await employ(a.id, "Nadia Example", shared);
    await employ(b.id, "Salim Example", elsewhere);
    keeper(a);
    const staff = async (id: string, role: "driver" | "supervisor") => (await record(id))[role].now!.crew.staffId;
    const id = await added({ driverMobile: own, supervisorMobile: shared });
    expect(await staff(id, "driver")).not.toBeNull();
    expect(await staff(id, "supervisor")).toBeNull();
    expect(await staff(await added({ driverMobile: elsewhere }), "driver")).toBeNull();
    expect(await saveCrewAction(id, "driver", await crewFields(id, "driver", { mobile: mobile() }))).toEqual({ ok: true }); // prettier-ignore
    expect(await staff(id, "driver")).toBeNull();
  });
});

describe("the files (decision 11)", () => {
  it("are served as the bus's page is checked: the other institution's only once the bus is shared", async () => {
    keeper(a);
    const id = await added();
    await backdate(id);
    const bf = attach(await busFields(id), "mulkiyah", pdf, "mulkiyah.pdf");
    expect(await saveBusAction(id, attach(bf, "photo2", jpg, "side.jpg"))).toEqual({ ok: true });
    const sf = attach(await crewFields(id, "supervisor"), "photo", jpg, "photo.jpg");
    expect(await saveCrewAction(id, "supervisor", sf)).toEqual({ ok: true });
    const saved = await record(id);
    const sup = saved.supervisor.now!.crew;
    expect(saved.mulkiyahPath).toMatch(new RegExp(`^${id}/.*\\.pdf$`));
    expect(sup.photoPath).toMatch(new RegExp(`^${sup.id}/.*\\.jpg$`));
    expect(store.has(`transport/${sup.photoPath}`)).toBe(true);

    expect((await get("mulkiyah", id)).headers.get("location")).toBe(
      `https://files.test/transport/${saved.mulkiyahPath}`,
    );
    expect((await get("photo2", id)).status).toBe(307);
    expect((await get("photo", sup.id)).status).toBe(307);
    expect((await get("photo1", id)).status).toBe(404);
    keeper(b);
    for (const [kind, of] of [
      ["mulkiyah", id],
      ["photo", sup.id],
    ])
      expect((await get(kind!, of!)).status).toBe(404);
    keeper(a);
    expect(await saveBusAction(id, await busFields(id, { at: [a.id, b.id] }))).toEqual({ ok: true });
    keeper(b);
    for (const [kind, of] of [
      ["mulkiyah", id],
      ["photo", sup.id],
    ])
      expect((await get(kind!, of!)).status).toBe(307);
    // an earlier one's papers are not on the page, so they are not served
    const next = { change: "new", from: today(), name: "Meera Example", mobile: mobile() } as const;
    expect(await saveCrewAction(id, "supervisor", await crewFields(id, "supervisor", next))).toEqual({ ok: true });
    expect((await get("photo", sup.id)).status).toBe(404);
    session.user = null;
    expect((await get("mulkiyah", id)).status).toBe(401);
  });

  it("refuses a file that is no PDF or picture, and keeps nothing of that save", async () => {
    keeper(a);
    const id = await added();
    const stored = store.size;
    const f = attach(await busFields(id), "mulkiyah", pdf, "mulkiyah.pdf");
    refused(await saveBusAction(id, attach(f, "photo1", Buffer.from("no"), "front.jpg")), "not_a_document");
    expect(store.size).toBe(stored);
    expect((await record(id)).mulkiyahPath).toBeNull();
  });
});

describe("Remove bus (gap 13)", () => {
  it("is refused while the other institution has a route on it", async () => {
    keeper(a);
    const id = await added({ at: [a, b] });
    await route(id, a);
    await route(id, b);
    refused(await removeBusAction(id), "other_route");
    expect(await busRecord(id)).not.toBeNull();
    // whoever keeps transport at both takes it, with both routes
    keeper(a, b);
    expect(await removeBusAction(id)).toEqual({ ok: true });
    expect(await busRecord(id)).toBeNull();
  });

  it("takes the actor's own routes with it, keeps the rows and frees the plate", async () => {
    keeper(a);
    const plate = newPlate();
    const id = await added({ at: [a, b], plate });
    await route(id, a);
    expect(await removeBusAction(id)).toEqual({ ok: true });
    expect(
      await db()
        .select()
        .from(busRoute)
        .where(and(eq(busRoute.busId, id), sql`removed_at is null`)),
    ).toEqual([]);
    expect(await db().select({ by: bus.removedBy }).from(bus).where(eq(bus.id, id))).toEqual([{ by: OFFICER }]);
    expect((await busList(a.id)).some((r) => r.id === id)).toBe(false);
    refused(await removeBusAction(id), "not_found");
    await added({ plate });
  });
});

// Task 3.5. The clock stands at 10 May 2027.
describe("a bus that has children", () => {
  beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-05-10T08:00:00Z") }));
  afterAll(() => void vi.useRealTimers());

  const areaOf = async (at: TestBooks) => (await db().select({ id: area.id }).from(area).where(eq(area.institutionId, at.id)))[0]!.id; // prettier-ignore
  async function put(at: TestBooks, routeId: string, ticks?: number) {
    const id = await rider(at.id, await areaOf(at), { ticks });
    const keeps = authUserFor(OFFICER, "transport_coordinator", at.id);
    expect(await placeStudent(keeps, { enrolmentId: id, routeId })).toEqual({ ok: true });
    return id;
  }
  const off = async (at: TestBooks, id: string) => {
    const now = (await studentTransport(id))!.place!;
    const keeps = authUserFor(OFFICER, "transport_coordinator", at.id);
    const input = { enrolmentId: id, routeId: null, seen: placeStamp(now, now.number) };
    expect(await savePlace(keeps, input)).toEqual({ ok: true });
  };
  const counts = async (busId: string) => ({
    list: (await busList(a.id)).find((r) => r.id === busId)!.students,
    record: (await record(busId)).students,
  });

  it("counts both institutions' children seated now, trip by trip", async () => {
    keeper(a);
    const busId = await added({ at: [a, b] });
    expect(await counts(busId)).toEqual({ list: [0], record: [0] });
    const ours = await addRoute(a.id, busId, [await areaOf(a)]);
    const theirs = await addRoute(b.id, busId, [await areaOf(b)]);
    const later = await addRoute(a.id, busId, [await areaOf(a)], { trip: 2 });
    await put(a, ours);
    await put(b, theirs);
    await put(a, ours, 0b1111 << 5); // starts in September
    expect(await counts(busId)).toEqual({ list: [2], record: [2] });
    await put(a, later);
    expect(await counts(busId)).toEqual({ list: [2, 1], record: [2, 1] });
    expect((await routeList(a.id)).find((r) => r.id === ours)!.students).toBe(1);
  });

  it("cannot be removed while a child has a place on it", async () => {
    keeper(a);
    const busId = await added();
    const id = await put(a, await addRoute(a.id, busId, [await areaOf(a)]), 0b1111 << 5);
    refused(await removeBusAction(busId), "has_students");
    expect(await busRecord(busId)).not.toBeNull();
    await off(a, id);
    expect(await removeBusAction(busId)).toEqual({ ok: true });
    expect(await busRecord(busId)).toBeNull();
  });
});
