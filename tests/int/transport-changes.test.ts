import "./setup";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { area, division, document, enrolment, feeChangeNote } from "@/lib/db/schema";
import { routesFor } from "@/lib/db/transport/places";
import { studentTransport } from "@/lib/db/transport/student";
import { withActor } from "@/lib/db/with-actor";
import { refreshDocuments } from "@/lib/documents/refresh";
import { placeStudent } from "@/lib/workflows/transport/places";
import { pupil, SUPER } from "./books";
import { code, gradeId, OFFICER } from "./forms";
import {
  addBus,
  addRoute,
  ALL_MONTHS,
  busLinesOf,
  cleanSchools,
  clock,
  coordinator,
  notesOf,
  placeRows,
  rider,
  school,
  type School,
  untouched,
  addToTransport,
  changeArea,
  skipMonths,
  stopTransport,
  seenNow,
} from "./riders";
import { authUserFor } from "./users";

// Stage 3 tasks 4.3 to 4.5: Change area, Stop transport, Skip months and Add student (R3, R4). The workflows and the
// database are real. A school of its own whose year, from 1 April 2027, bills April to June (bits 0 to 2) and
// September to March (bits 5 to 11); a bit is the month's place in the year.
const [APRIL, SEP, OCT, NOV, DEC, JAN, FEB, MAR] = [0, 5, 6, 7, 8, 9, 10, 11];
const bits = (...b: number[]) => b.reduce((m, x) => m | (1 << x), 0);
const from = (bit: number) => ALL_MONTHS & ~((1 << bit) - 1);
const to = (bit: number) => ALL_MONTHS & ((2 << bit) - 1);
let a: School;
let b: School;
let baniyas: string;
let wathba: string;
let unpriced: string;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-10-10T08:00:00Z") });
  [a, b] = [await school("TCA"), await school("TCB")];
  [baniyas, wathba] = [a.areas.Baniyas!, a.areas["Al Wathba"]!];
  const [made] = await db().insert(area).values({ institutionId: a.id, name: "Unpriced" }).returning({ id: area.id });
  unpriced = made!.id;
}, 60_000);
afterAll(async () => {
  vi.useRealTimers();
  await cleanSchools([a?.id, b?.id].filter((id) => id !== undefined));
}, 60_000);

const change = (id: string, over: Partial<Parameters<typeof changeArea>[1]> = {}) =>
  changeArea(coordinator(a.id), {
    enrolmentId: id,
    areaId: wathba,
    pickupPoint: "New gate",
    from: NOV,
    routeId: null,
    reason: "Moved house",
    shown: 5 * 80, // November to March
    ...over,
  });
const stop = (id: string, last: number | null, shown: number) =>
  stopTransport(coordinator(a.id), { enrolmentId: id, last, reason: "Parents drive", shown });
const skip = (id: string, months: number, shown: number) =>
  skipMonths(coordinator(a.id), { enrolmentId: id, months, reason: "Away", shown });
const add = (id: string, over: Partial<Parameters<typeof addToTransport>[1]> = {}) =>
  addToTransport(coordinator(a.id), {
    enrolmentId: id,
    areaId: baniyas,
    pickupPoint: "Gate",
    months: from(OCT),
    routeId: null,
    reason: "Asked",
    shown: 6 * 300,
    ...over,
  });

const enrolmentOf = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0]!;
const feeNotes = (id: string) => db().select().from(feeChangeNote).where(eq(feeChangeNote.enrolmentId, id));
const everything = async (id: string) => ({
  ...(await untouched([id])),
  places: await placeRows(id),
  notes: await notesOf(id),
  feeNotes: await feeNotes(id),
});
async function line(areaIds: string[], seats = 22) {
  const busId = await addBus([a.id], { seats });
  return { busId, routeId: await addRoute(a.id, busId, areaIds) };
}
const place = async (id: string, routeId: string) =>
  expect(code(await placeStudent(coordinator(a.id), { enrolmentId: id, routeId, reason: undefined }))).toBe("ok");
/** A rider placed on 10 October on a route that covers these areas. */
async function riding(areaIds: string[] = [baniyas, wathba]) {
  clock("2027-10-10");
  const own = await line(areaIds);
  const id = await rider(a.id, baniyas, { pickupPoint: "Old gate" });
  await place(id, own.routeId);
  return { ...own, id };
}
/** The seats taken on a route's trip from one day to another, the child asked about aside. */
const taken = async (routeId: string, fromDay: string, toDay: string) =>
  (
    await routesFor({ institutionId: a.id, areaId: baniyas, from: fromDay, to: toDay, except: crypto.randomUUID() })
  ).find((r) => r.id === routeId)!.taken;
const pointOn = async (id: string, day: string) => {
  clock(day);
  const place = (await studentTransport(id))!.place!;
  return [place.areaName, place.pickupPoint];
};

describe("Change area (R3)", () => {
  it("moves the child on their own route when it covers the area: the old place ends the day before", async () => {
    const { id, routeId } = await riding();
    expect(code(await change(id))).toBe("ok");
    expect(await placeRows(id)).toMatchObject([
      { routeId, areaId: baniyas, pickupPoint: "Old gate", lastDay: "2027-10-31", cancelledAt: null, position: 1 },
      { routeId, areaId: wathba, pickupPoint: "New gate", firstDay: "2027-11-01", lastDay: null, position: 1 },
    ]);
    expect(await pointOn(id, "2027-10-28")).toEqual(["Baniyas", "Old gate"]);
    expect(await pointOn(id, "2027-11-02")).toEqual(["Al Wathba", "New gate"]);
    expect(await enrolmentOf(id)).toMatchObject({ areaId: wathba, pickupPoint: "New gate" });
    expect(await busLinesOf(id)).toEqual([
      { areaId: baniyas, monthMask: to(OCT), amount: 300 },
      { areaId: wathba, monthMask: from(NOV), amount: 380 },
    ]);
    expect(await notesOf(id)).toContainEqual({
      summary: "Area changed from Baniyas to Al Wathba from November 2027",
      reason: "Moved house",
    });
  });

  it("leaves the child Not assigned when the old route does not cover the area", async () => {
    const { id } = await riding([baniyas]);
    expect(code(await change(id))).toBe("ok");
    expect(await placeRows(id)).toMatchObject([{ areaId: baniyas, lastDay: "2027-10-31", cancelledAt: null }]);
  });

  it("takes the route chosen in the same save, and no other that does not cover the area", async () => {
    const { id, routeId } = await riding([baniyas]);
    const elsewhere = await line([baniyas]);
    const chosen = await line([wathba]);
    const before = await everything(id);
    expect(code(await change(id, { routeId: elsewhere.routeId }))).toBe("no_route");
    expect(await everything(id)).toEqual(before);
    expect(code(await change(id, { routeId: chosen.routeId }))).toBe("ok");
    expect(await placeRows(id)).toMatchObject([
      { routeId, lastDay: "2027-10-31" },
      { routeId: chosen.routeId, areaId: wathba, firstDay: "2027-11-01", position: 1 },
    ]);
  });

  it("asks for a reason before a full trip", async () => {
    const { id, routeId } = await riding([baniyas]);
    const full = await line([baniyas], 1);
    await place(await rider(a.id, baniyas), full.routeId);
    // the same area with a new point, so that no fee asks for the reason
    const onto = (reason: string | undefined) =>
      change(id, { areaId: baniyas, routeId: full.routeId, reason, shown: 0 });
    const before = await everything(id);
    expect(code(await onto(undefined))).toBe("full");
    expect(await everything(id)).toEqual(before);
    expect(code(await onto("Sits with a sister"))).toBe("ok");
    expect((await placeRows(id)).map((p) => p.routeId)).toEqual([routeId, full.routeId]);
    expect((await notesOf(id)).at(-1)!.reason).toBe("Sits with a sister");
  });

  it("gives the same area a new point with no fee, no reason and no new card", async () => {
    const { id } = await riding();
    const [d] = await db()
      .insert(division)
      .values({
        institutionId: a.id,
        academicYearId: a.year,
        programId: (await enrolmentOf(id)).programId,
        gradeId: await gradeId("GRADE-7", a.id),
        name: "A",
        capacity: 25,
      })
      .returning({ id: division.id });
    await withActor(SUPER, "test", async (tx) => {
      await tx.update(enrolment).set({ divisionId: d!.id, status: "enrolled" }).where(eq(enrolment.id, id));
      await refreshDocuments(tx, id);
    });
    const cards = () => db().select().from(document).where(eq(document.enrolmentId, id)).orderBy(asc(document.id));
    const before = { cards: await cards(), lines: await busLinesOf(id), version: (await enrolmentOf(id)).feePlanId };
    expect(before.cards.map((c) => c.kind).sort()).toEqual(["id_card", "ot_card"]);
    expect(code(await change(id, { areaId: baniyas, reason: undefined, shown: 0 }))).toBe("ok");
    expect(await cards()).toEqual(before.cards);
    expect(await busLinesOf(id)).toEqual(before.lines);
    expect(await feeNotes(id)).toEqual([]);
    expect(await enrolmentOf(id)).toMatchObject({ areaId: baniyas, pickupPoint: "New gate" });
    expect((await placeRows(id)).map((p) => [p.pickupPoint, p.lastDay])).toEqual([
      ["Old gate", "2027-10-31"],
      ["New gate", null],
    ]);
    expect(await notesOf(id)).toContainEqual({
      summary: "New pick-up and drop point from November 2027",
      reason: null,
    });
  });

  it("brings a change that has not begun forward: the fees move with the bus", async () => {
    const { id } = await riding();
    expect(code(await change(id, { from: JAN, shown: 3 * 80 }))).toBe("ok");
    expect(code(await change(id, { shown: 0 }))).toBe("fees_moved");
    expect(code(await change(id, { shown: 2 * 80 }))).toBe("ok"); // the same area, from November now
    expect(await busLinesOf(id)).toEqual([
      { areaId: baniyas, monthMask: to(OCT), amount: 300 },
      { areaId: wathba, monthMask: from(NOV), amount: 380 },
    ]);
    expect((await notesOf(id)).at(-1)!.summary).toBe("Area changed to Al Wathba from November 2027");
  });

  it("refuses an area without a price, and a month that has passed", async () => {
    const { id } = await riding();
    const before = await everything(id);
    expect(code(await change(id, { areaId: unpriced }))).toBe("no_price");
    expect(code(await change(id, { areaId: b.areas.Baniyas! }))).toBe("no_price");
    expect(code(await change(id, { from: SEP, shown: 7 * 80 }))).toBe("no_month");
    expect(await everything(id)).toEqual(before);
    expect(code(await change(id, { from: OCT, shown: 6 * 80 }))).toBe("ok"); // the month we are in is open
  });
});

describe("Stop transport (R3)", () => {
  it("bills the last month and keeps the seat to its end", async () => {
    const { id, routeId } = await riding();
    clock("2027-11-10");
    expect(code(await stop(id, NOV, -4 * 300))).toBe("ok");
    expect(await busLinesOf(id)).toEqual([{ areaId: baniyas, monthMask: to(NOV), amount: 300 }]);
    expect(await enrolmentOf(id)).toMatchObject({ transportOptIn: true, transportUntil: "2027-11-30" });
    expect(await placeRows(id)).toMatchObject([{ lastDay: "2027-11-30", cancelledAt: null }]);
    expect(await taken(routeId, "2027-11-30", "2027-11-30")).toBe(1);
    expect(await taken(routeId, "2027-12-01", "2028-03-31")).toBe(0);
    expect(await notesOf(id)).toContainEqual({
      summary: "Transport stopped after November 2027",
      reason: "Parents drive",
    });
  });

  it("is no stop with the last billed month, nor after a month that has passed", async () => {
    const { id } = await riding();
    const before = await everything(id);
    expect(code(await stop(id, MAR, 0))).toBe("no_month");
    expect(code(await stop(id, SEP, -6 * 300))).toBe("no_month");
    expect(await everything(id)).toEqual(before);
  });

  it("None: a child who never rode is billed nothing and leaves the bus, until the first month is over", async () => {
    clock("2027-04-10");
    const own = await line([baniyas]);
    const id = await rider(a.id, baniyas);
    const late = await rider(a.id, baniyas);
    await place(id, own.routeId);
    expect(code(await stop(id, null, -10 * 300))).toBe("ok");
    expect(await busLinesOf(id)).toEqual([{ areaId: baniyas, monthMask: 0, amount: 300 }]);
    expect(await enrolmentOf(id)).toMatchObject({ transportOptIn: false, transportUntil: null });
    expect((await placeRows(id)).map((p) => p.cancelledAt !== null)).toEqual([true]);
    expect(await notesOf(id)).toContainEqual({ summary: "Transport stopped: never rode", reason: "Parents drive" });

    const before = await everything(late);
    for (const day of ["2027-05-01", "2028-02-10"]) {
      clock(day);
      expect(code(await stop(late, null, -10 * 300))).toBe("no_month");
    }
    expect(await everything(late)).toEqual(before);
  });

  it("refuses a last month before the first one ridden: that child never rode", async () => {
    clock("2027-07-20");
    const id = await rider(a.id, baniyas, { ticks: from(SEP) });
    const before = await everything(id);
    expect(code(await stop(id, 2, 0))).toBe("no_month"); // June
    expect(await everything(id)).toEqual(before);
    clock("2027-10-10");
  });

  it("counts the first billed month of a child who joins later", async () => {
    clock("2027-09-20");
    const id = await rider(a.id, baniyas, { ticks: from(SEP) });
    expect(code(await stop(id, null, -7 * 300))).toBe("ok");
  });
});

describe("Skip months (R3)", () => {
  it("refuses this month and the months before it", async () => {
    const { id } = await riding();
    const before = await everything(id);
    expect(code(await skip(id, from(OCT), 0))).toBe("no_month");
    expect(code(await skip(id, from(NOV) | bits(APRIL), 0))).toBe("no_month");
    expect(await everything(id)).toEqual(before);
  });

  it("takes a coming month off and puts it back, keeping the seat and the number", async () => {
    const { id, routeId } = await riding();
    await place(await rider(a.id, baniyas), routeId);
    const places = await placeRows(id);
    expect(code(await skip(id, from(NOV) & ~bits(DEC, FEB), -2 * 300))).toBe("ok");
    expect(await busLinesOf(id)).toEqual([{ areaId: baniyas, monthMask: ALL_MONTHS & ~bits(DEC, FEB), amount: 300 }]);
    expect(await placeRows(id)).toEqual(places);
    clock("2027-12-10");
    expect((await studentTransport(id))!.place).toMatchObject({ number: 1, of: 2 });
    clock("2027-10-10");
    expect(code(await skip(id, from(NOV) & ~bits(FEB), 300))).toBe("ok");
    expect(await busLinesOf(id)).toEqual([{ areaId: baniyas, monthMask: ALL_MONTHS & ~bits(FEB), amount: 300 }]);
    expect(await notesOf(id)).toEqual([
      expect.anything(),
      { summary: "Skips December 2027, February 2028", reason: "Away" },
      { summary: "Rides again in December 2027", reason: "Away" },
    ]);
  });

  it("leaves at least one month on, so that a month can always be put back (Codex on #342)", async () => {
    clock("2027-03-10"); // before the year: every month is still to come
    const id = await rider(a.id, baniyas);
    const before = await everything(id);
    expect(code(await skip(id, 0, -10 * 300))).toBe("none_left");
    expect(await everything(id)).toEqual(before);
    expect(code(await skip(id, bits(MAR), -9 * 300))).toBe("ok");
    expect(code(await skip(id, ALL_MONTHS, 9 * 300))).toBe("ok");
    clock("2027-10-10");
  });

  it("starts a place not begun with the first month put back, and keeps the seat of one taken off", async () => {
    clock("2027-05-10");
    const { routeId } = await line([baniyas]);
    const id = await rider(a.id, baniyas, { ticks: from(OCT) }); // September was skipped before the child was placed
    await place(id, routeId);
    expect(await placeRows(id)).toMatchObject([{ firstDay: "2027-10-01" }]);
    expect(code(await skip(id, from(SEP), 300))).toBe("ok");
    expect(await placeRows(id)).toMatchObject([{ firstDay: "2027-09-01", cancelledAt: null }]);
    expect(code(await skip(id, from(OCT), -300))).toBe("ok");
    expect(await placeRows(id)).toMatchObject([{ firstDay: "2027-09-01", cancelledAt: null }]);
    clock("2027-10-10");
  });

  it("puts a month back at the price of the area ridden then, not of one that begins later", async () => {
    const { id } = await riding();
    expect(code(await change(id, { from: JAN, shown: 3 * 80 }))).toBe("ok");
    expect(code(await skip(id, from(DEC), -300))).toBe("ok");
    expect(code(await skip(id, from(NOV), 380))).toBe("fees_moved");
    expect(code(await skip(id, from(NOV), 300))).toBe("ok");
    expect(await busLinesOf(id)).toEqual([
      { areaId: baniyas, monthMask: to(DEC), amount: 300 },
      { areaId: wathba, monthMask: from(JAN), amount: 380 },
    ]);
  });

  it("puts a month back at its own area's price for a child without a bus too (Codex on #342)", async () => {
    clock("2027-10-10");
    const id = await rider(a.id, baniyas); // Not assigned
    expect(code(await change(id, { from: JAN, shown: 3 * 80 }))).toBe("ok");
    expect(code(await skip(id, from(NOV) & ~bits(JAN), -380))).toBe("ok");
    expect(code(await skip(id, from(NOV), 300))).toBe("fees_moved");
    expect(code(await skip(id, from(NOV), 380))).toBe("ok");
    expect(await busLinesOf(id)).toEqual([
      { areaId: baniyas, monthMask: to(DEC), amount: 300 },
      { areaId: wathba, monthMask: from(JAN), amount: 380 },
    ]);
  });

  it("refuses months opened before somebody else's, though the figures agree (Codex on #342)", async () => {
    const { id } = await riding();
    expect(code(await skip(id, from(NOV) & ~bits(JAN), -300))).toBe("ok");
    const seen = await seenNow(id); // two windows open now
    expect(code(await skip(id, from(NOV) & ~bits(FEB), 0))).toBe("ok"); // the first moves the skip to February
    const before = await everything(id);
    // the second skips March too, from the months it was opened with: January still off, February on
    const old = { enrolmentId: id, months: from(NOV) & ~bits(JAN, MAR), reason: "Away", shown: -300, seen };
    expect(code(await skipMonths(coordinator(a.id), old))).toBe("stale");
    expect(await everything(id)).toEqual(before);
  });

  it("does not end the seat with the year's last month", async () => {
    const { id, routeId } = await riding();
    expect(code(await skip(id, from(NOV) & ~bits(MAR), -300))).toBe("ok");
    expect((await enrolmentOf(id)).transportUntil).toBeNull();
    expect(await placeRows(id)).toMatchObject([{ lastDay: null, cancelledAt: null }]);
    expect(await taken(routeId, "2028-03-01", "2028-03-31")).toBe(1);
  });
});

describe("Add student (R4)", () => {
  it("bills a child from October when added on 25 October, without a route", async () => {
    clock("2027-10-25");
    const id = await pupil(a.id);
    expect(code(await add(id, { months: from(SEP), shown: 7 * 300 }))).toBe("no_month");
    expect(code(await add(id))).toBe("ok");
    expect(await busLinesOf(id)).toEqual([{ areaId: baniyas, monthMask: from(OCT), amount: 300 }]);
    expect(await enrolmentOf(id)).toMatchObject({
      transportOptIn: true,
      areaId: baniyas,
      pickupPoint: "Gate",
      transportUntil: null,
    });
    expect(await placeRows(id)).toEqual([]);
    expect(await notesOf(id)).toEqual([{ summary: "Added to transport from October 2027", reason: "Asked" }]);
    expect(await feeNotes(id)).toHaveLength(1);
  });

  it("places the child on the route chosen, from today", async () => {
    clock("2027-10-25");
    const { routeId } = await line([baniyas]);
    const id = await pupil(a.id);
    expect(code(await add(id, { routeId }))).toBe("ok");
    expect(await placeRows(id)).toMatchObject([{ routeId, areaId: baniyas, firstDay: "2027-10-25", position: 1 }]);
  });

  it("takes a child back after a stop", async () => {
    const { id, routeId } = await riding();
    expect(code(await stop(id, OCT, -5 * 300))).toBe("ok");
    clock("2027-11-05");
    expect(code(await add(id, { months: from(DEC), routeId, shown: 4 * 300 }))).toBe("ok");
    expect(await busLinesOf(id)).toEqual([{ areaId: baniyas, monthMask: ALL_MONTHS & ~bits(NOV), amount: 300 }]);
    expect(await enrolmentOf(id)).toMatchObject({ transportOptIn: true, transportUntil: null });
    expect((await placeRows(id)).map((p) => [p.firstDay, p.lastDay])).toEqual([
      ["2027-10-10", "2027-10-31"],
      ["2027-12-01", null],
    ]);
  });

  it("lets a family think again before the stop is reached: the months after it only", async () => {
    const { id, routeId } = await riding();
    expect(code(await stop(id, NOV, -4 * 300))).toBe("ok");
    expect(code(await add(id, { months: from(NOV), shown: 5 * 300 }))).toBe("no_month");
    expect(code(await add(id, { months: from(DEC), shown: 4 * 300, routeId }))).toBe("ok");
    expect((await enrolmentOf(id)).transportUntil).toBeNull();
    expect(await busLinesOf(id)).toEqual([{ areaId: baniyas, monthMask: ALL_MONTHS, amount: 300 }]);
    expect(await placeRows(id)).toMatchObject([
      { lastDay: "2027-11-30", cancelledAt: null },
      { firstDay: "2027-12-01", lastDay: null, cancelledAt: null },
    ]);
  });

  it("bills a child who uses transport and was never billed", async () => {
    clock("2027-10-25");
    const id = await rider(a.id, baniyas, { billed: false });
    expect(code(await add(id))).toBe("ok");
    expect(await busLinesOf(id)).toEqual([{ areaId: baniyas, monthMask: from(OCT), amount: 300 }]);
  });

  it("refuses a child who rides already, and an area without a price", async () => {
    const { id } = await riding();
    const walker = await pupil(a.id);
    const before = [await everything(id), await everything(walker)];
    expect(code(await add(id))).toBe("rides");
    expect(code(await add(walker, { areaId: unpriced }))).toBe("no_price");
    expect([await everything(id), await everything(walker)]).toEqual(before);
  });
});

describe("who may change transport", () => {
  it("is not the other institution's coordinator, nor an admission officer", async () => {
    const { id } = await riding();
    const walker = await pupil(a.id);
    const before = [await everything(id), await everything(walker)];
    for (const who of [coordinator(b.id), authUserFor(OFFICER, "admission_officer", a.id)]) {
      const of = { enrolmentId: id, reason: "Test" };
      const move = { ...of, areaId: wathba, pickupPoint: "Gate", from: NOV, routeId: null, shown: 400 };
      expect(code(await changeArea(who, move))).toBe("not_found");
      expect(code(await stopTransport(who, { ...of, last: NOV, shown: -1200 }))).toBe("not_found");
      expect(code(await skipMonths(who, { ...of, months: from(DEC), shown: -300 }))).toBe("not_found");
      const added = { ...of, enrolmentId: walker, areaId: baniyas, pickupPoint: "Gate", months: from(OCT) };
      expect(code(await addToTransport(who, { ...added, routeId: null, shown: 1800 }))).toBe("not_found");
    }
    expect([await everything(id), await everything(walker)]).toEqual(before);
  });
});
