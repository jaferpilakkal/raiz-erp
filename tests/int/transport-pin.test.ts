import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { enrolment, family, feeChangeNote, student, transportRequest } from "@/lib/db/schema";
import { busTrips } from "@/lib/db/transport/bus-list";
import { pinStamp, transportChild } from "@/lib/db/transport/child";
import { withActor } from "@/lib/db/with-actor";
import { askTransportInput } from "@/lib/validators/transport-requests";
import { pinInput } from "@/lib/validators/transport-places";
import { recordInputs } from "@/lib/validators/students";
import { saveStudentSection } from "@/lib/workflows/students";
import { placePin, verifyPin } from "@/lib/workflows/transport/pin";
import { placeStudent, savePlace, placeStamp } from "@/lib/workflows/transport/places";
import { acceptRequest, askTransport } from "@/lib/workflows/transport/requests";
import { SUPER } from "./books";
import { code, OFFICER } from "./forms";
import {
  addBus,
  addRoute,
  addToTransport,
  changeArea,
  cleanSchools,
  clock,
  coordinator,
  nextYear,
  notesOf,
  placeRows,
  rider,
  school,
  type School,
  seenNow,
  untouched,
} from "./riders";
import { authUserFor, rolesFor } from "./users";

// Stage 3 tasks 7.1 and 7.2 (C5, DR-57): the pick-up pin. The workflows, the database and its trigger are real; the
// session is stubbed. The clock stands at 10 October 2027.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { verifyPinAction } = await import("@/lib/actions/bus-places");

const [NOV, DEC] = [7, 8]; // the months' places in the year
const FROM_NOV = (1 << 7) | (1 << 8) | (0b111 << 9);
let a: School;
let b: School;
let baniyas: string;
let wathba: string;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-10-10T08:00:00Z") });
  [a, b] = [await school("TPA"), await school("TPB")];
  [baniyas, wathba] = [a.areas.Baniyas!, a.areas["Al Wathba"]!];
}, 60_000);
afterAll(async () => {
  vi.useRealTimers();
  await cleanSchools([a?.id, b?.id].filter((id) => id !== undefined));
}, 60_000);

const HERE = { lat: 24.301234, lng: 54.637891 };
const THERE = { lat: 24.350001, lng: 54.690002 };
const enrolmentOf = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0]!;
const verified = async (id: string) => (await enrolmentOf(id)).pinVerifiedBy !== null;
const pin = (id: string, at = HERE) => placePin(OFFICER, { enrolmentId: id, ...at });
const stampOf = async (id: string) => pinStamp((await transportChild(id))!);
const verify = async (id: string, who = coordinator(a.id), seen?: string) =>
  verifyPin(who, { enrolmentId: id, seen: seen ?? (await stampOf(id)) });
/** A rider with a pin, verified. */
async function pinned(over: Parameters<typeof rider>[2] = {}) {
  clock("2027-10-10");
  const id = await rider(a.id, baniyas, { pickupPoint: "Old gate", ...over });
  expect(code(await pin(id))).toBe("ok");
  expect(code(await verify(id))).toBe("ok");
  return id;
}
async function line(areaIds: string[], seats = 22) {
  const busId = await addBus([a.id], { seats });
  return { busId, routeId: await addRoute(a.id, busId, areaIds) };
}
const place = async (id: string, routeId: string) =>
  expect(code(await placeStudent(coordinator(a.id), { enrolmentId: id, routeId, reason: undefined }))).toBe("ok");
const pinsOf = async (id: string) =>
  (await placeRows(id)).filter((p) => !p.cancelledAt).map((p) => [p.pickupPoint, p.pinLat, p.pinLng, p.lastDay]);
const change = async (id: string, over: Partial<Parameters<typeof changeArea>[1]> = {}) =>
  code(
    await changeArea(coordinator(a.id), {
      enrolmentId: id,
      areaId: baniyas,
      pickupPoint: "New gate",
      from: NOV,
      routeId: null,
      reason: undefined,
      shown: 0,
      ...over,
    }),
  );
/** What a pin must never move: the fees, the documents and the fees' notes. */
const money = async (id: string) => {
  const { plans, lines, documents } = await untouched([id]);
  const feeNotes = await db().select().from(feeChangeNote).where(eq(feeChangeNote.enrolmentId, id));
  return { plans, lines, documents, feeNotes };
};

describe("placing and verifying", () => {
  it("is placed, moved and verified; a move takes the verification off, and no fee or document moves", async () => {
    const id = await rider(a.id, baniyas);
    const before = await money(id);
    expect(code(await verify(id, coordinator(a.id), "x"))).toBe("no_pin");
    expect(code(await pin(id))).toBe("ok");
    expect(await enrolmentOf(id)).toMatchObject({ pinLat: HERE.lat, pinLng: HERE.lng, pinVerifiedBy: null });
    expect((await enrolmentOf(id)).pinPlacedAt).not.toBeNull();
    expect(code(await verify(id))).toBe("ok");
    expect(await enrolmentOf(id)).toMatchObject({ pinVerifiedBy: OFFICER });
    expect((await enrolmentOf(id)).pinVerifiedAt).not.toBeNull();
    expect(code(await pin(id, THERE))).toBe("ok");
    expect(await enrolmentOf(id)).toMatchObject({ pinLat: THERE.lat, pinVerifiedAt: null, pinVerifiedBy: null });
    expect(await notesOf(id)).toMatchObject(
      ["Pick-up pin placed by the parent", "Pick-up pin verified", "Pick-up pin placed by the parent"].map(
        (summary) => ({ summary }),
      ),
    );
    expect(await money(id)).toEqual(before);
  });

  it("is not verified when it moved after the window was opened", async () => {
    const id = await rider(a.id, baniyas);
    await pin(id);
    const opened = await stampOf(id);
    clock("2027-10-11");
    await pin(id, THERE);
    expect(code(await verify(id, coordinator(a.id), opened))).toBe("moved");
    expect(await verified(id)).toBe(false);
    clock("2027-10-10");
  });

  it("is not verified for a point saved after the window was opened, nor for a child off the bus", async () => {
    const id = await rider(a.id, baniyas);
    await pin(id);
    const opened = await stampOf(id);
    expect(await change(id)).toBe("ok");
    expect(code(await verify(id, coordinator(a.id), opened))).toBe("moved");
    await withActor(SUPER, "test", (tx) =>
      tx.update(enrolment).set({ transportUntil: "2027-09-30" }).where(eq(enrolment.id, id)),
    );
    expect(code(await verify(id))).toBe("not_riding");
    expect(await verified(id)).toBe(false);
  });

  it("keeps the name of who verified it first", async () => {
    const id = await pinned();
    const first = (await enrolmentOf(id)).pinVerifiedAt;
    clock("2027-10-12");
    expect(code(await verify(id, authUserFor(SUPER, "super_admin", a.id)))).toBe("ok");
    expect(await enrolmentOf(id)).toMatchObject({ pinVerifiedAt: first, pinVerifiedBy: OFFICER });
    expect((await notesOf(id)).filter((n) => n.summary === "Pick-up pin verified")).toHaveLength(1);
    clock("2027-10-10");
  });

  it("refuses a pin with half of it missing, rather than read it as 0", () => {
    const parse = (lat: unknown, lng: unknown) =>
      pinInput.safeParse({ enrolmentId: crypto.randomUUID(), lat, lng }).success;
    expect(parse("24.3", 54.6)).toBe(true);
    for (const none of [null, undefined, "", " ", false, [], "x"]) expect(parse(none, 54.6)).toBe(false);
    expect(parse(91, 54.6)).toBe(false);
  });

  it("takes a pin of next year, and refuses one for a year that is over or a child who left", async () => {
    const now = await rider(a.id, baniyas);
    const later = await nextYear(now, a, { areaId: baniyas });
    expect(code(await pin(later, THERE))).toBe("ok");
    expect((await enrolmentOf(now)).pinLat).toBeNull(); // each year has its own
    clock("2028-05-01");
    expect(code(await pin(now))).toBe("not_here");
    clock("2027-10-10");
    await withActor(SUPER, "test", (tx) =>
      tx
        .update(enrolment)
        .set({ status: "withdrawn", statusReason: "Left", statusEffectiveDate: "2027-10-10" })
        .where(eq(enrolment.id, now)),
    );
    expect(code(await pin(now))).toBe("not_here");
  });

  it("is verified by the child's own coordinator only", async () => {
    const id = await rider(a.id, baniyas);
    await pin(id);
    for (const who of [
      coordinator(b.id),
      authUserFor(OFFICER, "admission_officer", a.id),
      authUserFor(OFFICER, "accountant", a.id),
    ])
      expect(code(await verify(id, who))).toBe("not_found");
    const signIn = (role: Role, at: string) => {
      session.user = { id: OFFICER, ...rolesFor(role, [at]), isActive: true, institutionIds: [at], fullName: "Test", email: null, employmentId: null } satisfies SessionUser; // prettier-ignore
    };
    const form = new FormData();
    form.set("seen", await stampOf(id));
    for (const [role, at] of [
      ["transport_coordinator", b.id],
      ["accountant", a.id],
    ] as const) {
      signIn(role, at);
      expect(code(await verifyPinAction(id, undefined, form))).toBe("not_found");
    }
    expect(await verified(id)).toBe(false);
    signIn("transport_coordinator", a.id);
    expect(await verifyPinAction(id, undefined, form)).toEqual({ ok: true });
  });

  it("answers several verifies of one bus's children at once", async () => {
    const { routeId } = await line([baniyas]);
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) {
      const id = await rider(a.id, baniyas);
      await place(id, routeId);
      await pin(id);
      ids.push(id);
    }
    const seen = await Promise.all(ids.map(stampOf));
    const saved = await Promise.all(ids.map((id, i) => verify(id, coordinator(a.id), seen[i])));
    expect(saved.map(code)).toEqual(ids.map(() => "ok"));
  }, 30_000);

  it("is kept off the database when half of it is missing, or off the earth", async () => {
    const id = await rider(a.id, baniyas);
    const write = (set: Partial<typeof enrolment.$inferInsert>) =>
      withActor(SUPER, "test", (tx) => tx.update(enrolment).set(set).where(eq(enrolment.id, id)));
    await expect(write({ pinLat: 1 })).rejects.toThrow();
    await expect(write({ pinLat: 91, pinLng: 1, pinPlacedAt: new Date() })).rejects.toThrow();
    await expect(write({ pinVerifiedAt: new Date(), pinVerifiedBy: OFFICER })).rejects.toThrow();
  });
});

describe("a new area or pick-up point takes the verification off", () => {
  it("Change area: the place on the old bus keeps the old pin, and the moved pin goes to the new one alone", async () => {
    const { routeId } = await line([baniyas, wathba]);
    const id = await pinned();
    await place(id, routeId);
    expect(await change(id)).toBe("ok");
    expect(await enrolmentOf(id)).toMatchObject({ pinLat: HERE.lat, pinVerifiedAt: null, pinVerifiedBy: null });
    expect(await pinsOf(id)).toEqual([
      ["Old gate", HERE.lat, HERE.lng, "2027-10-31"],
      ["New gate", HERE.lat, HERE.lng, null],
    ]);
    expect(code(await pin(id, THERE))).toBe("ok");
    expect(await pinsOf(id)).toEqual([
      ["Old gate", HERE.lat, HERE.lng, "2027-10-31"],
      ["New gate", THERE.lat, THERE.lng, null],
    ]);
  });

  it("a moved pin leaves the places that are over, and reaches one without a point", async () => {
    const [x, y] = [await line([baniyas]), await line([baniyas])];
    clock("2027-10-10");
    const id = await rider(a.id, baniyas, { pickupPoint: undefined });
    await withActor(SUPER, "test", (tx) => tx.update(enrolment).set({ pickupPoint: null }).where(eq(enrolment.id, id)));
    await pin(id);
    await place(id, x.routeId);
    clock("2027-10-20");
    const [at] = await placeRows(id);
    const seen = placeStamp({ id: at!.id, routeId: x.routeId, busId: x.busId, trip: 1 }, 1);
    expect(code(await savePlace(coordinator(a.id), { enrolmentId: id, routeId: y.routeId, number: undefined, reason: undefined, seen }))).toBe("ok"); // prettier-ignore
    clock("2027-10-25");
    await pin(id, THERE);
    expect((await placeRows(id)).map((p) => p.pinLat)).toEqual([HERE.lat, THERE.lat]);
    clock("2027-10-10");
  });

  it("another route before a new point begins takes the old point's pin", async () => {
    const [x, y] = [await line([baniyas]), await line([baniyas])];
    const id = await pinned();
    await place(id, x.routeId);
    expect(await change(id)).toBe("ok"); // from November
    await pin(id, THERE);
    const [at] = await placeRows(id);
    const seen = placeStamp({ id: at!.id, routeId: x.routeId, busId: x.busId, trip: 1 }, 1);
    clock("2027-10-12");
    expect(code(await savePlace(coordinator(a.id), { enrolmentId: id, routeId: y.routeId, number: undefined, reason: undefined, seen }))).toBe("ok"); // prettier-ignore
    const old = (await placeRows(id)).filter((p) => p.pickupPoint === "Old gate");
    expect(old.map((p) => p.pinLat)).toEqual([HERE.lat, HERE.lat]);
    clock("2027-10-10");
  });

  it("the same point saved again keeps it, and another route takes the pin along", async () => {
    const [x, y] = [await line([baniyas]), await line([baniyas])];
    const id = await pinned();
    await place(id, x.routeId);
    expect((await placeRows(id))[0]).toMatchObject({ pinLat: HERE.lat, pinLng: HERE.lng });
    expect(await change(id, { pickupPoint: "Old gate", routeId: y.routeId })).toBe("ok");
    expect(await verified(id)).toBe(true);
    clock("2027-11-02"); // the new route runs from November
    const [at] = (await placeRows(id)).slice(-1);
    const seen = placeStamp({ id: at!.id, routeId: y.routeId, busId: y.busId, trip: 1 }, 1);
    expect(code(await savePlace(coordinator(a.id), { enrolmentId: id, routeId: x.routeId, number: undefined, reason: undefined, seen }))).toBe("ok"); // prettier-ignore
    expect((await placeRows(id)).map((p) => p.pinLat)).toEqual([HERE.lat, HERE.lat, HERE.lat]);
  });

  it("another area with the same words is another point", async () => {
    const id = await pinned();
    expect(await change(id, { areaId: wathba, pickupPoint: "Old gate", reason: "Moved", shown: 5 * 80 })).toBe("ok");
    expect(await verified(id)).toBe(false);
  });

  it("Add student", async () => {
    const id = await pinned();
    await withActor(SUPER, "test", (tx) =>
      tx.update(enrolment).set({ transportOptIn: false }).where(eq(enrolment.id, id)),
    );
    expect(await verified(id)).toBe(true);
    const add = { enrolmentId: id, areaId: baniyas, pickupPoint: "Gate", months: FROM_NOV, routeId: null, reason: "Asked", shown: 0 }; // prettier-ignore
    expect(code(await addToTransport(coordinator(a.id), add))).toBe("ok");
    expect(await verified(id)).toBe(false);
  });

  it("an accepted request", async () => {
    const id = await pinned();
    await withActor(SUPER, "test", (tx) =>
      tx.update(enrolment).set({ transportOptIn: false }).where(eq(enrolment.id, id)),
    );
    const asked = askTransportInput.parse({ enrolmentId: id, kind: "start", areaId: baniyas, pickupPoint: "Villa 8", months: FROM_NOV }); // prettier-ignore
    expect(code(await askTransport(OFFICER, asked))).toBe("ok");
    const [r] = await db().select().from(transportRequest).where(eq(transportRequest.enrolmentId, id));
    const accepted = await acceptRequest(coordinator(a.id), { requestId: r!.id, routeId: null, fullReason: undefined, shown: 0, seen: await seenNow(id) }); // prettier-ignore
    expect(accepted).toEqual({ ok: true, months: FROM_NOV });
    expect(await verified(id)).toBe(false);
  });

  it("next year following: its own pin is verified no more, and keeps its place", async () => {
    const id = await pinned();
    const later = await nextYear(id, a, { areaId: baniyas, pickupPoint: "Old gate" });
    expect(code(await pin(later, THERE))).toBe("ok");
    expect(code(await verify(later))).toBe("ok");
    const { routeId } = await line([baniyas]);
    await place(later, routeId);
    expect(await change(id)).toBe("ok");
    expect(await enrolmentOf(later)).toMatchObject({ pickupPoint: "New gate", pinLat: THERE.lat, pinVerifiedBy: null }); // prettier-ignore
    expect(await pinsOf(later)).toEqual([["New gate", THERE.lat, THERE.lng, null]]);
  });

  it("next year following back to its place's point takes next year's live pin", async () => {
    const id = await rider(a.id, baniyas, { pickupPoint: "Example gate" });
    const later = await nextYear(id, a, { areaId: baniyas, pickupPoint: "Old gate" });
    const [x, y] = [await line([baniyas]), await line([baniyas])];
    await pin(later);
    await place(later, x.routeId);
    expect(await change(later, { from: DEC })).toBe("ok"); // next year's own change, from its December
    await pin(later, THERE);
    expect(await change(id, { pickupPoint: "Old gate", routeId: y.routeId })).toBe("ok");
    const now = (await placeRows(later)).filter((p) => !p.cancelledAt && p.routeId === y.routeId);
    expect(now.map((p) => [p.pickupPoint, p.pinLat])).toEqual([["Old gate", THERE.lat]]);
  });

  it("the student's page, for a child without the bus", async () => {
    const id = await pinned();
    // after a stop: the area is the office's again and the point is kept (gap 17)
    await withActor(SUPER, "test", (tx) =>
      tx.update(enrolment).set({ transportUntil: "2027-09-30" }).where(eq(enrolment.id, id)),
    );
    const save = async (areaId: string) => {
      const { studentId } = await enrolmentOf(id);
      const [{ version, familyId, familyVersion }] = await db().select({ version: student.version, familyId: family.id, familyVersion: family.version }).from(student).innerJoin(family, eq(family.id, student.familyId)).where(eq(student.id, studentId)); // prettier-ignore
      const posted = {
        version,
        familyId,
        familyVersion,
        previousSchool: "NIL",
        completedClass: "NIL",
        villaDetails: "Villa 2",
        areaId,
      };
      return saveStudentSection(OFFICER, id, "school", recordInputs.school.parse(posted));
    };
    expect(await save(baniyas)).toEqual({ ok: true });
    expect(await verified(id)).toBe(true);
    expect(await save(wathba)).toEqual({ ok: true });
    expect(await verified(id)).toBe(false);
  });
});

describe("the mark on the bus's list (R6, R9)", () => {
  it("is on a child whose pin is placed and not verified, and on no other", async () => {
    const { busId, routeId } = await line([baniyas]);
    const ids = [await pinned({ name: "Aisha Example" }), await rider(a.id, baniyas, { name: "Bilal Example" })];
    ids.push(await rider(a.id, baniyas, { name: "Sara Example" }));
    await pin(ids[2]!);
    for (const id of ids) await place(id, routeId);
    const [trip] = await busTrips(busId);
    expect(trip!.rows.map((r) => [r.name, r.pinUnverified])).toEqual([
      ["Aisha Example", false],
      ["Bilal Example", false],
      ["Sara Example", true],
    ]);
  });

  it("stays by an old point nobody verified, though the new one's pin is verified", async () => {
    const { busId, routeId } = await line([baniyas]);
    clock("2027-10-10");
    const id = await rider(a.id, baniyas, { pickupPoint: "Old gate" });
    await pin(id);
    await place(id, routeId);
    expect(await change(id)).toBe("ok"); // from November
    await pin(id, THERE);
    expect(code(await verify(id))).toBe("ok");
    const shown = async () => (await busTrips(busId))[0]!.rows.map((r) => [r.pickupPoint, r.pinUnverified]);
    expect(await shown()).toEqual([["Old gate", true]]);
    clock("2027-11-02");
    expect(await shown()).toEqual([["New gate", false]]);
    clock("2027-10-10");
  });
});
