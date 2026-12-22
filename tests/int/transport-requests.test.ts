import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { area, enrolment, transportRequest } from "@/lib/db/schema";
import { today } from "@/lib/db/applications";
import { busLinesOf as linesOf } from "@/lib/db/transport/changes";
import { transportChild } from "@/lib/db/transport/child";
import { transportRequests } from "@/lib/db/transport/requests";
import { withActor } from "@/lib/db/with-actor";
import { transportChange } from "@/lib/transport/change";
import { requestChange } from "@/lib/transport/request";
import { askTransportInput } from "@/lib/validators/transport-requests";
import { changeStatus } from "@/lib/workflows/students";
import { skipMonths } from "@/lib/workflows/transport/changes";
import { placeStudent } from "@/lib/workflows/transport/places";
import { acceptRequest, askTransport, declineRequest, takeBackTransport } from "@/lib/workflows/transport/requests";
import { ADMIN, pupil, SUPER } from "./books";
import { code, OFFICER } from "./forms";
import {
  addBus,
  addRoute,
  ALL_MONTHS,
  busLinesOf,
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
import { authUserFor } from "./users";

// Stage 3 tasks 6.1 and 6.2 (R8): a parent asks to start, stop or skip, and the coordinator accepts or declines. The
// workflows and the database are real. The year from 1 April 2027 bills April to June (bits 0 to 2) and September to
// March (bits 5 to 11).
const [SEP, OCT, NOV, DEC, JAN, FEB] = [5, 6, 7, 8, 9, 10];
const bits = (...b: number[]) => b.reduce((m, x) => m | (1 << x), 0);
const from = (bit: number) => ALL_MONTHS & ~((1 << bit) - 1);
const to = (bit: number) => ALL_MONTHS & ((2 << bit) - 1);
let a: School;
let b: School;
let baniyas: string;
let wathba: string;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-10-10T08:00:00Z") });
  [a, b] = [await school("TRA"), await school("TRB")];
  [baniyas, wathba] = [a.areas.Baniyas!, a.areas["Al Wathba"]!];
}, 60_000);
afterAll(async () => {
  vi.useRealTimers();
  await cleanSchools([a?.id, b?.id].filter((id) => id !== undefined));
}, 60_000);

type Ask = { kind: "start" | "stop" | "skip"; months: number; areaId?: string; note?: string };
const ask = (enrolmentId: string, over: Ask) =>
  askTransport(
    OFFICER,
    askTransportInput.parse({
      enrolmentId,
      ...(over.kind === "start" ? { areaId: wathba, pickupPoint: "Villa 8" } : {}),
      ...over,
    }),
  );
const requestsOf = (enrolmentId: string) =>
  db().select().from(transportRequest).where(eq(transportRequest.enrolmentId, enrolmentId));
const asked = async (enrolmentId: string, over: Ask) => {
  expect(code(await ask(enrolmentId, over))).toBe("ok");
  return (await requestsOf(enrolmentId)).find((r) => !r.outcome)!.id;
};
type Answer = { shown: number; routeId?: string; fullReason?: string; who?: ReturnType<typeof coordinator> };
/** Accept as its window posts it: opened just before the save. */
const accept = async (requestId: string, { shown, routeId, fullReason, who }: Answer) => {
  const [r] = await db().select().from(transportRequest).where(eq(transportRequest.id, requestId));
  return acceptRequest(who ?? coordinator(a.id), {
    requestId,
    routeId: routeId ?? null,
    fullReason,
    shown,
    seen: r ? await seenNow(r.enrolmentId) : "",
  });
};
/** The difference the Accept window shows today, worked out as it does. */
const windowShows = async (requestId: string, monthly = 0) => {
  const [r] = await db().select().from(transportRequest).where(eq(transportRequest.id, requestId));
  const c = (await transportChild(r!.enrolmentId))!;
  const { bus } = requestChange(r!, c, today(), monthly)!;
  return transportChange(c.year, await linesOf(c.feePlanId), bus).difference;
};
const decline = (requestId: string, who = coordinator(a.id)) =>
  declineRequest(who, { requestId, reason: "Please call me first." });
const outcomeOf = async (id: string) =>
  (await db().select().from(transportRequest).where(eq(transportRequest.id, id)))[0]!.outcome;
const enrolmentOf = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0]!;

async function line(areaIds: string[], seats = 22) {
  const busId = await addBus([a.id], { seats });
  return { busId, routeId: await addRoute(a.id, busId, areaIds) };
}
const place = async (id: string, routeId: string) =>
  expect(code(await placeStudent(coordinator(a.id), { enrolmentId: id, routeId, reason: undefined }))).toBe("ok");
/** A child placed on 10 October on their own route from Baniyas. */
async function riding() {
  clock("2027-10-10");
  const { routeId } = await line([baniyas, wathba]);
  const id = await rider(a.id, baniyas, { pickupPoint: "Old gate" });
  await place(id, routeId);
  return { id, routeId };
}
/** An approved child without transport. */
const walker = (name?: string) => pupil(a.id, name, a.year);
const startFrom = (bit: number, note?: string) => ({ kind: "start" as const, months: from(bit), note });

describe("accepting runs the change and ends the request (R8)", () => {
  it("a start: added from November for +1,900, on the chosen route, in the parent's words", async () => {
    clock("2027-10-10");
    const { routeId } = await line([wathba]);
    await line([wathba]); // two routes: the coordinator picks
    const id = await walker();
    const request = await asked(id, startFrom(NOV, "Her mother has a new job"));
    expect(await windowShows(request, 380)).toBe(1900);
    expect(await accept(request, { shown: 1900, routeId })).toEqual({ ok: true, months: from(NOV) });
    expect(await busLinesOf(id)).toEqual([{ areaId: wathba, monthMask: from(NOV), amount: 380 }]);
    expect(await enrolmentOf(id)).toMatchObject({ transportOptIn: true, areaId: wathba, pickupPoint: "Villa 8" });
    expect(await placeRows(id)).toMatchObject([{ routeId, firstDay: "2027-11-01", cancelledAt: null }]);
    expect(await notesOf(id)).toEqual([
      { summary: "Added to transport from November 2027", reason: "Her mother has a new job" },
    ]);
    expect(await requestsOf(id)).toMatchObject([{ outcome: "accepted", answeredBy: OFFICER, answerReason: null }]);
  });

  it("a start with no route picked is Not assigned, also where no route covers the area", async () => {
    clock("2027-10-10");
    const id = await walker();
    const request = await asked(id, { ...startFrom(NOV), areaId: a.areas.Mussafah });
    expect(code(await accept(request, { shown: 2500 }))).toBe("ok");
    expect(await placeRows(id)).toEqual([]);
    expect(await enrolmentOf(id)).toMatchObject({ transportOptIn: true, areaId: a.areas.Mussafah });
    expect((await notesOf(id))[0]!.reason).toBe("Asked by the parent");
  });

  it("a stop from December takes 1,200 off and ends the place with November", async () => {
    const { id } = await riding();
    const request = await asked(id, { kind: "stop", months: from(DEC) });
    expect(await windowShows(request)).toBe(-1200);
    expect(await accept(request, { shown: -4 * 300 })).toEqual({ ok: true, months: from(DEC) });
    expect(await busLinesOf(id)).toEqual([{ areaId: baniyas, monthMask: to(NOV), amount: 300 }]);
    expect((await enrolmentOf(id)).transportUntil).toBe("2027-11-30");
    expect((await placeRows(id))[0]).toMatchObject({ lastDay: "2027-11-30" });
  });

  it("a stop also stops an approved next year (gap 9)", async () => {
    const { id } = await riding();
    const later = await nextYear(id, a, { areaId: baniyas });
    const request = await asked(id, { kind: "stop", months: from(DEC) });
    expect(code(await accept(request, { shown: -1200 }))).toBe("ok");
    expect(await enrolmentOf(later)).toMatchObject({ transportOptIn: false });
    expect((await busLinesOf(later)).every((l) => !l.monthMask)).toBe(true);
  });

  it("a skip takes January's 300 off and keeps the seat", async () => {
    const { id, routeId } = await riding();
    const request = await asked(id, { kind: "skip", months: bits(JAN), note: "Travelling" });
    expect(await windowShows(request)).toBe(-300);
    expect(await accept(request, { shown: -300 })).toEqual({ ok: true, months: bits(JAN) });
    expect(await busLinesOf(id)).toEqual([{ areaId: baniyas, monthMask: ALL_MONTHS & ~bits(JAN), amount: 300 }]);
    expect(await placeRows(id)).toMatchObject([{ routeId, lastDay: null }]);
    expect(await notesOf(id)).toContainEqual({ summary: "Skips January 2028", reason: "Travelling" });
  });

  it("a month that passed while it waited is left as it was", async () => {
    const { id } = await riding();
    const stop = await asked(id, { kind: "stop", months: from(NOV) });
    const other = await walker();
    const start = await asked(other, startFrom(OCT));
    clock("2027-11-05");
    // November has come: it is billed, so the stop takes December to March off and the start begins in November
    expect(await windowShows(stop)).toBe(-1200);
    expect(await accept(stop, { shown: -4 * 300 })).toEqual({ ok: true, months: from(DEC) });
    expect((await enrolmentOf(id)).transportUntil).toBe("2027-11-30");
    expect(await accept(start, { shown: 5 * 380 })).toEqual({ ok: true, months: from(NOV) });
  });

  it("in the summer a stop from September ends the ride with June", async () => {
    clock("2027-05-10");
    const id = await rider(a.id, baniyas);
    const request = await asked(id, { kind: "stop", months: from(SEP) });
    clock("2027-07-20");
    expect(await windowShows(request)).toBe(-2100);
    expect(await accept(request, { shown: -7 * 300 })).toEqual({ ok: true, months: from(SEP) });
    expect((await enrolmentOf(id)).transportUntil).toBe("2027-06-30");
    clock("2027-10-10");
  });

  it("nothing left to change: it waits for the coordinator to decline it", async () => {
    const { id } = await riding();
    const request = await asked(id, { kind: "skip", months: bits(NOV) });
    clock("2027-11-05");
    expect(code(await accept(request, { shown: 0 }))).toBe("nothing_left");
    expect(await outcomeOf(request)).toBeNull();
    expect(code(await decline(request))).toBe("ok");
    expect(await requestsOf(id)).toMatchObject([{ outcome: "declined", answerReason: "Please call me first." }]);
  });
});

describe("what stops an accept leaves the request waiting and changes nothing", () => {
  it("a price that moved", async () => {
    const { id } = await riding();
    const request = await asked(id, { kind: "skip", months: bits(FEB) });
    const before = await untouched([id]);
    expect(code(await accept(request, { shown: -200 }))).toBe("fees_moved");
    expect(await untouched([id])).toEqual(before);
    expect(await outcomeOf(request)).toBeNull();
    expect(code(await accept(request, { shown: -300 }))).toBe("ok");
  });

  it("a window opened before somebody else's change", async () => {
    const { id } = await riding();
    const request = await asked(id, { kind: "stop", months: from(DEC) });
    const seen = await seenNow(id);
    const own = { enrolmentId: id, months: from(NOV) & ~bits(JAN), reason: "Away", shown: -300, seen };
    expect(code(await skipMonths(coordinator(a.id), own))).toBe("ok");
    const late = { requestId: request, routeId: null, fullReason: undefined, shown: -1200, seen };
    expect(code(await acceptRequest(coordinator(a.id), late))).toBe("stale");
    expect(await outcomeOf(request)).toBeNull();
    // January was skipped before: 900 is left to take off, and the bus comes in none of the four months
    expect(await windowShows(request)).toBe(-900);
    expect(await accept(request, { shown: -900 })).toEqual({ ok: true, months: from(DEC) });
  });

  it("a full trip asks for a reason of its own: the parent's words do not open it", async () => {
    clock("2027-10-10");
    const { routeId } = await line([wathba], 1);
    await place(await rider(a.id, wathba), routeId);
    const id = await walker();
    const request = await asked(id, startFrom(NOV, "Please, we need this bus"));
    const before = await untouched([id]);
    expect(code(await accept(request, { shown: 1900, routeId }))).toBe("full");
    expect(await untouched([id])).toEqual(before);
    expect(await outcomeOf(request)).toBeNull();
    expect(code(await accept(request, { shown: 1900, routeId, fullReason: "Sits with her sister" }))).toBe("ok");
    expect((await notesOf(id))[0]!.reason).toBe("Please, we need this bus · Sits with her sister");
  });
});

describe("one answer, whoever is quicker", () => {
  it("two answers at the same moment leave one outcome and one change", async () => {
    for (const second of ["accept", "decline"] as const) {
      const { id } = await riding();
      const request = await asked(id, { kind: "stop", months: from(DEC) });
      const results = await Promise.all([
        accept(request, { shown: -1200 }),
        second === "accept" ? accept(request, { shown: -1200 }) : decline(request),
      ]);
      expect(results.map(code).sort()).toEqual(["ended", "ok"]);
      const outcome = await outcomeOf(request);
      expect((await enrolmentOf(id)).transportUntil).toBe(outcome === "accepted" ? "2027-11-30" : null);
      expect(await notesOf(id)).toHaveLength(outcome === "accepted" ? 2 : 1); // placed, and stopped
    }
  }, 30_000);

  it("five accepts onto one bus at once all answer", async () => {
    clock("2027-10-10");
    const { routeId } = await line([wathba]);
    const requests: string[] = [];
    for (let i = 0; i < 5; i++) requests.push(await asked(await walker(), startFrom(NOV)));
    const results = await Promise.all(requests.map((r) => accept(r, { shown: 1900, routeId })));
    expect(results.map(code)).toEqual(Array(5).fill("ok"));
  }, 30_000);
});

describe("asking, taking back and leaving (decision 10, gap 16)", () => {
  it("refuses what could not be accepted then", async () => {
    const { id } = await riding();
    const other = await walker();
    const [made] = await db().insert(area).values({ institutionId: a.id, name: "No price" }).returning({ id: area.id });
    for (const [child, over, refusal] of [
      [id, startFrom(NOV), "rides"],
      [other, { ...startFrom(NOV), areaId: made!.id }, "no_price"],
      [other, { ...startFrom(NOV), areaId: b.areas.Baniyas }, "no_price"],
      [other, startFrom(SEP), "no_month"],
      [other, { kind: "stop", months: from(DEC) }, "not_riding"],
      [other, { kind: "skip", months: bits(JAN) }, "not_riding"],
      [id, { kind: "skip", months: bits(OCT) }, "no_month"], // this month is billed
      [id, { kind: "stop", months: from(OCT) }, "no_month"],
      [id, { kind: "stop", months: bits(DEC) }, "no_month"], // not every month from it on
    ] as const)
      expect(code(await ask(child, over))).toBe(refusal);
    expect(await requestsOf(id)).toEqual([]);
    expect(await requestsOf(other)).toEqual([]);
  });

  it("one waiting for each child, this year or next; taken back, another may be asked", async () => {
    const { id } = await riding();
    const next = await nextYear(id, a, { areaId: baniyas });
    const request = await asked(id, { kind: "skip", months: bits(JAN) });
    expect(code(await ask(id, { kind: "stop", months: from(DEC) }))).toBe("one_waits");
    expect(code(await ask(next, { kind: "stop", months: ALL_MONTHS }))).toBe("one_waits");
    expect(code(await takeBackTransport(OFFICER, { requestId: request, enrolmentId: next }))).toBe("not_found");
    expect(code(await takeBackTransport(OFFICER, { requestId: request, enrolmentId: id }))).toBe("ok");
    expect(await outcomeOf(request)).toBe("taken_back");
    expect(code(await accept(request, { shown: -300 }))).toBe("ended");
    expect(code(await ask(id, { kind: "stop", months: from(DEC) }))).toBe("ok");
  });

  it("a withdrawal closes the request; an ended one is never changed or deleted", async () => {
    const { id } = await riding();
    const request = await asked(id, { kind: "skip", months: bits(JAN) });
    const gone = { id, version: (await enrolmentOf(id)).version, effectiveDate: "2027-10-10", reason: "Moved away" };
    expect((await changeStatus(ADMIN.id, { ...gone, status: "withdrawn" })).ok).toBe(true);
    expect(await outcomeOf(request)).toBe("closed");
    expect(code(await ask(id, { kind: "skip", months: bits(FEB) }))).toBe("not_here");
    const own = eq(transportRequest.id, request);
    await expect(
      withActor(SUPER, "test", (tx) => tx.update(transportRequest).set({ outcome: "accepted" }).where(own)),
    ).rejects.toThrow();
    await expect(withActor(SUPER, "test", (tx) => tx.delete(transportRequest).where(own))).rejects.toThrow();
  });

  it("only the institution's coordinator answers: the others are told what an unknown id is told", async () => {
    const { id } = await riding();
    const request = await asked(id, { kind: "skip", months: bits(JAN) });
    for (const who of [coordinator(b.id), authUserFor(OFFICER, "admission_officer", a.id)]) {
      expect(await accept(request, { shown: -300, who })).toEqual(await accept(crypto.randomUUID(), { shown: 0, who }));
      expect(code(await accept(request, { shown: -300, who }))).toBe("not_found");
      expect(code(await decline(request, who))).toBe("not_found");
    }
    expect(await outcomeOf(request)).toBeNull();
    expect((await transportRequests(a.id)).waiting.map((r) => r.id)).toContain(request);
    expect((await transportRequests(b.id)).waiting).toEqual([]);
  });
});
