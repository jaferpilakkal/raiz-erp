import "./setup";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { enrolment, feeChangeNote, student } from "@/lib/db/schema";
import { studentTransport } from "@/lib/db/transport/student";
import { busTrips } from "@/lib/db/transport/bus-list";
import { withActor } from "@/lib/db/with-actor";
import { nextYearStudents } from "@/lib/db/transport/students";
import { yearsOf } from "@/lib/db/years";
import { approveApplication } from "@/lib/workflows/approve";
import { confirmApplication } from "@/lib/workflows/review";
import { lockBuses } from "@/lib/workflows/transport/lock";
import { note, placeStamp, placeStudent, savePlace } from "@/lib/workflows/transport/places";
import { pupil, SUPER } from "./books";
import { code, fixtures, row, waiterFor } from "./forms";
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
  payOn,
  placeRows,
  rider,
  school,
  type School,
  untouched,
  addToTransport,
  changeArea,
  skipMonths,
  stopTransport,
} from "./riders";

// Stage 3 task 4.9 (C1, DR-18; gaps 9 and 10): next year follows this year's change of area, point, route and stop, in
// the same transaction, and an approval after such a change asks Transportation to look. The workflows and the database
// are real. Each school has 2027–2028 and 2028–2029 at prices of their own.
const NOV = 7;
const DEC = 8;
const from = (bit: number) => ALL_MONTHS & ~((1 << bit) - 1);
const f = fixtures(`tnext-${Date.now()}`);
let a: School;
let b: School; // the other institution, with no Mussafah
let baniyas: string;
let wathba: string;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-10-10T08:00:00Z") });
  a = await school("TNA");
  b = await school("TNB", { Baniyas: 300, "Al Wathba": 380 }, { Baniyas: 360, "Al Wathba": 430 });
  [baniyas, wathba] = [a.areas.Baniyas!, a.areas["Al Wathba"]!];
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
    shown: 5 * 80,
    ...over,
  });
const stop = (id: string) =>
  stopTransport(coordinator(a.id), { enrolmentId: id, last: NOV, reason: "Parents drive", shown: -4 * 300 });

const enrolmentOf = async (id: string) => (await db().select().from(enrolment).where(eq(enrolment.id, id)))[0]!;
const feeNotes = (id: string) => db().select().from(feeChangeNote).where(eq(feeChangeNote.enrolmentId, id));
const everything = async (id: string) => ({
  ...(await untouched([id])),
  places: await placeRows(id),
  notes: await notesOf(id),
  feeNotes: await feeNotes(id),
});
/** A child of this year and the same child approved for next year. */
async function twoYears(at: School = a, over: { transport?: boolean; areaName?: string } = {}) {
  clock("2027-10-10");
  const now = await rider(a.id, baniyas, { pickupPoint: "Example gate" });
  const later = await nextYear(now, at, { areaId: at.areas[over.areaName ?? "Baniyas"]!, transport: over.transport });
  return { now, later };
}
const line = async (areaIds: string[], seats = 22) => {
  const busId = await addBus([a.id], { seats });
  return { busId, routeId: await addRoute(a.id, busId, areaIds) };
};
const place = async (id: string, routeId: string) =>
  expect(code(await placeStudent(coordinator(a.id), { enrolmentId: id, routeId, reason: undefined }))).toBe("ok");

describe("what a new pick-up point leaves alone next year (review of PR 4)", () => {
  const point = (id: string, over = {}) => change(id, { areaId: baniyas, reason: undefined, shown: 0, ...over });

  it("another area of next year's own, its fees and its point", async () => {
    const { now, later } = await twoYears(a, { areaName: "Al Wathba" });
    await payOn(later, 500, "2027-10-10");
    const before = await everything(later);
    expect(code(await point(now))).toBe("ok");
    expect(await everything(later)).toEqual(before);
  });

  it("next year's own route: only the point is new", async () => {
    const { now, later } = await twoYears();
    const [x, y] = [await line([baniyas]), await line([baniyas])];
    await place(now, x.routeId);
    await place(later, y.routeId);
    expect(code(await point(now, { routeId: x.routeId }))).toBe("ok"); // the window posts the present route
    expect((await studentTransport(later))!.place).toMatchObject({ routeId: y.routeId, pickupPoint: "New gate" });
    expect((await enrolmentOf(later)).transportCheck).toBeNull();
  });

  it("asks for a reason when only next year's fees move", async () => {
    const { now, later } = await twoYears();
    const skipped = { enrolmentId: now, months: 0, reason: "Away", shown: -5 * 300 };
    expect(code(await skipMonths(coordinator(a.id), skipped))).toBe("ok"); // nothing billed from November on
    const before = [await everything(now), await everything(later)];
    expect(code(await change(now, { reason: undefined, shown: 0 }))).toBe("reason_needed");
    expect([await everything(now), await everything(later)]).toEqual(before);
    expect(code(await change(now, { shown: 0 }))).toBe("ok");
    expect((await feeNotes(later))[0]!.note).toBe("Moved house");
  });
});

describe.each([
  ["before", false],
  ["after", true],
])("next year at the same institution, %s its first payment", (_, paid) => {
  const both = async () => {
    const ids = await twoYears();
    if (paid) await payOn(ids.later, 500, "2027-10-10");
    return ids;
  };

  it("takes a new area at next year's own price, with a fee note of its own", async () => {
    const { now, later } = await both();
    expect(code(await change(now))).toBe("ok");
    expect(await busLinesOf(later)).toEqual([
      { areaId: baniyas, monthMask: 0, amount: 350 },
      { areaId: wathba, monthMask: ALL_MONTHS, amount: 420 },
    ]);
    expect(await enrolmentOf(later)).toMatchObject({ areaId: wathba, pickupPoint: "New gate", transportCheck: null });
    expect(await feeNotes(later)).toHaveLength(1);
    expect((await notesOf(later))[0]).toEqual({
      summary: expect.stringMatching(/^As in 2027-2028: Area changed from Baniyas to Al Wathba/),
      reason: "Moved house",
    });
  });

  it("takes a new pick-up point, with no fee", async () => {
    const { now, later } = await both();
    const lines = await busLinesOf(later);
    expect(code(await change(now, { areaId: baniyas, reason: undefined, shown: 0 }))).toBe("ok");
    expect(await enrolmentOf(later)).toMatchObject({ areaId: baniyas, pickupPoint: "New gate" });
    expect(await busLinesOf(later)).toEqual(lines);
    expect(await feeNotes(later)).toEqual([]);
  });

  it("stops too, and leaves the bus it had next year", async () => {
    const { now, later } = await both();
    const { routeId } = await line([baniyas]);
    await place(later, routeId);
    expect(code(await stop(now))).toBe("ok");
    expect(await busLinesOf(later)).toEqual([{ areaId: baniyas, monthMask: 0, amount: 350 }]);
    expect(await enrolmentOf(later)).toMatchObject({ transportOptIn: false, transportUntil: null });
    expect((await placeRows(later)).map((p) => p.cancelledAt !== null)).toEqual([true]);
    expect(await feeNotes(later)).toHaveLength(1);
  });
});

describe("next year without transport", () => {
  it("gets the new area only", async () => {
    const { now, later } = await twoYears(a, { transport: false });
    expect(code(await change(now))).toBe("ok");
    expect(await enrolmentOf(later)).toMatchObject({
      areaId: wathba,
      transportOptIn: false,
      pickupPoint: "Example gate",
    });
    expect(await busLinesOf(later)).toEqual([]);
    expect(await feeNotes(later)).toEqual([]);
  });
});

describe("another route alone", () => {
  /** This year on a route in Baniyas; next year on `own`, in Al Wathba. */
  async function placed(own: boolean) {
    const { now, later } = await twoYears(a, { areaName: "Al Wathba" });
    const old = await line([baniyas]);
    const theirs = await line([wathba]);
    await place(now, old.routeId);
    if (own) await place(later, theirs.routeId);
    return { now, later, own: theirs.routeId };
  }
  const take = async (id: string, routeId: string) => {
    const shown = (await studentTransport(id))!.place!;
    const seen = placeStamp(shown, shown.number);
    const r = await savePlace(coordinator(a.id), {
      enrolmentId: id,
      routeId,
      number: undefined,
      reason: undefined,
      seen,
    });
    expect(code(r)).toBe("ok");
  };
  const routesOf = async (id: string) =>
    (await placeRows(id)).filter((p) => !p.cancelledAt).map((p) => [p.routeId, p.areaId]);

  it("follows when the route covers next year's area", async () => {
    const { now, later } = await placed(true);
    const wide = await line([baniyas, wathba]);
    await take(now, wide.routeId);
    expect(await routesOf(later)).toEqual([[wide.routeId, wathba]]);
    expect(await notesOf(later)).toHaveLength(2);
  });

  it("leaves next year on its own route when the new one does not cover its area", async () => {
    const { now, later, own } = await placed(true);
    const narrow = await line([baniyas]);
    const before = await everything(later);
    await take(now, narrow.routeId);
    expect(await routesOf(later)).toEqual([[own, wathba]]);
    expect(await everything(later)).toEqual(before);
  });

  it("leaves next year Not assigned when it was", async () => {
    const { now, later } = await placed(false);
    await take(now, (await line([baniyas, wathba])).routeId);
    expect(await placeRows(later)).toEqual([]);
  });
});

describe("next year at the other institution", () => {
  it("takes the area of the same name there, at that institution's price", async () => {
    const { now, later } = await twoYears(b);
    expect(code(await change(now))).toBe("ok");
    expect(await enrolmentOf(later)).toMatchObject({
      areaId: b.areas["Al Wathba"],
      pickupPoint: "New gate",
      transportCheck: null,
    });
    expect(await busLinesOf(later)).toEqual([
      { areaId: b.areas.Baniyas, monthMask: 0, amount: 350 },
      { areaId: b.areas["Al Wathba"], monthMask: ALL_MONTHS, amount: 430 },
    ]);
  });

  it("is left to look at when it has no priced area of that name", async () => {
    const { now, later } = await twoYears(b);
    const before = await untouched([later]);
    expect(code(await change(now, { areaId: a.areas.Mussafah, shown: 5 * 200 }))).toBe("ok");
    expect(await enrolmentOf(later)).toMatchObject({
      areaId: b.areas.Baniyas,
      pickupPoint: "Example gate",
      transportCheck: "next_year",
      transportCheckOn: "2027-10-10",
    });
    expect(await busLinesOf(later)).toMatchObject([{ areaId: b.areas.Baniyas, monthMask: ALL_MONTHS }]);
    expect((await untouched([later])).lines).toEqual(before.lines);
    expect((await notesOf(later))[0]!.summary).toContain("no priced area Mussafah");
  });

  it("stops too", async () => {
    const { now, later } = await twoYears(b);
    expect(code(await stop(now))).toBe("ok");
    expect(await busLinesOf(later)).toMatchObject([{ monthMask: 0 }]);
    expect((await enrolmentOf(later)).transportOptIn).toBe(false);
  });
});

describe("what never follows", () => {
  it("a skip", async () => {
    const { now, later } = await twoYears();
    const before = await everything(later);
    const skipped = { enrolmentId: now, months: from(NOV) & ~(1 << DEC), reason: "Away", shown: -300 };
    expect(code(await skipMonths(coordinator(a.id), skipped))).toBe("ok");
    expect(await everything(later)).toEqual(before);
  });

  it("Add student", async () => {
    clock("2027-10-10");
    const now = await pupil(a.id);
    const later = await nextYear(now, a, { areaId: baniyas, transport: false });
    const before = await everything(later);
    const added = { enrolmentId: now, areaId: wathba, pickupPoint: "Gate", months: from(NOV), routeId: null };
    expect(code(await addToTransport(coordinator(a.id), { ...added, reason: "Asked", shown: 5 * 380 }))).toBe("ok");
    expect(await everything(later)).toEqual(before);
  });
});

describe("when next year cannot be saved", () => {
  it.each([
    ["a change of area", change],
    ["a stop", stop],
  ])("neither is this year, for %s", async (_, save) => {
    const { now, later } = await twoYears();
    const { routeId } = await line([baniyas, wathba]);
    await place(now, routeId);
    await place(later, routeId);
    const before = [await everything(now), await everything(later)];
    const fn = `s3_fail_${Date.now()}`;
    await db().execute(
      sql.raw(`create function ${fn}() returns trigger language plpgsql as $$ begin
        if new.id = '${later}' then raise exception 'injected failure'; end if; return new; end $$`),
    );
    await db().execute(
      sql.raw(`create trigger ${fn} before update on enrolment for each row execute function ${fn}()`),
    );
    try {
      await expect(save(now)).rejects.toThrow();
    } finally {
      await db().execute(sql.raw(`drop trigger ${fn} on enrolment`));
      await db().execute(sql.raw(`drop function ${fn}()`));
    }
    expect([await everything(now), await everything(later)]).toEqual(before);
  });
});

/** A re-registration for next year of this year's child, as the parent filled it in. */
async function send(now: string, areaId: string, pickupPoint = "Old gate", transportOptIn = "yes") {
  const [s] = await db()
    .select({ no: student.admissionNo, name: student.fullName, dob: student.dob })
    .from(student)
    .innerJoin(enrolment, eq(enrolment.studentId, student.id))
    .where(eq(enrolment.id, now));
  const id = await f.submit({
    institutionId: a.id,
    year: "2028-2029",
    admissionType: "re_registration",
    claimedAdmissionNo: s!.no,
    studentName: s!.name,
    dob: s!.dob,
    areaId,
    transportOptIn,
    pickupPoint,
  });
  return { id, no: s!.no };
}
async function approve({ id, no }: { id: string; no: string }) {
  const form = await row(id);
  const confirmed = {
    version: form.version,
    gradeId: form.gradeId,
    admissionType: form.admissionType,
    admissionNo: no,
    admissionDate: "2028-04-01",
  };
  expect(code(await confirmApplication(SUPER, id, confirmed, "confirm"))).toBe("ok");
  expect(code(await approveApplication(SUPER, id, { confirmLink: true }))).toBe("ok");
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  return e!;
}
/** This year's child on the bus from Baniyas. */
const child = async () => {
  clock("2027-10-10");
  return rider(a.id, baniyas, { pickupPoint: "Old gate" });
};

describe("a new form approved after this year's change (checkNextYear)", () => {
  it("gets the mark when the form, sent before the change, answers otherwise", async () => {
    const now = await child();
    const form = await send(now, baniyas, "Old gate");
    expect(code(await change(now))).toBe("ok");
    expect(await approve(form)).toMatchObject({ transportCheck: "next_year", areaId: baniyas });
  });

  it("gets no mark when the form answers the same", async () => {
    const now = await child();
    const form = await send(now, wathba, "New gate");
    expect(code(await change(now))).toBe("ok");
    expect(await approve(form)).toMatchObject({ transportCheck: null });
  });

  it("gets the mark when this year stopped and the form asks for the bus", async () => {
    const now = await child();
    const form = await send(now, baniyas, "Old gate");
    expect(code(await stop(now))).toBe("ok");
    expect(await approve(form)).toMatchObject({ transportCheck: "next_year" });
  });

  it("gets no mark when the form was sent after the change", async () => {
    const now = await child();
    expect(code(await change(now))).toBe("ok");
    const form = await send(now, baniyas, "Old gate");
    expect(await approve(form)).toMatchObject({ transportCheck: null });
  });
});

describe("a place goes on at the approval (Y8)", () => {
  const listed = async (id: string) => {
    const year = (await yearsOf([a.id])).find((y) => y.id === a.next)!;
    return (await nextYearStudents(year)).find((c) => c.id === id);
  };
  const nextOf = async (now: string, areaId = baniyas, transport?: string) =>
    (await approve(await send(now, areaId, "Old gate", transport))).id;
  const notAssigned = async (later: string, why: unknown, was: string | null = null) => {
    expect(await placeRows(later)).toEqual([]);
    expect(await listed(later)).toMatchObject({ place: null, why, was, newFamily: false });
  };

  it("keeps the route and the number from next year's first day, at next year's price for every month", async () => {
    const ahead = await child();
    const now = await child();
    const { busId, routeId } = await line([baniyas]);
    await place(ahead, routeId);
    await place(now, routeId);
    const skipped = { enrolmentId: now, months: from(NOV) & ~(1 << DEC), reason: "Away", shown: -300 };
    expect(code(await skipMonths(coordinator(a.id), skipped))).toBe("ok");
    const [mine] = await placeRows(now);
    // the form names the parents the list prints, so only who rides and in what order is compared
    const riders = async () => (await busTrips(busId)).map((t) => t.rows.map((r) => [r.placeId, r.number]));
    const before = [await placeRows(now), await riders()];

    const later = await nextOf(now);
    expect(await placeRows(later)).toMatchObject([
      { routeId, position: mine!.position, areaId: baniyas, firstDay: "2028-04-01", lastDay: null, cancelledAt: null },
    ]);
    expect(await busLinesOf(later)).toEqual([{ areaId: baniyas, monthMask: ALL_MONTHS, amount: 350 }]);
    expect((await notesOf(later))[0]!.summary).toMatch(/^Keeps the place on the .* route$/);
    expect(await listed(later)).toMatchObject({ place: { routeId }, why: null, was: null, newFamily: false });
    expect([await placeRows(now), await riders()]).toEqual(before);

    // on the first day the new place is on the bus's list, this year's are gone
    const [trip] = await busTrips(busId, "2028-04-01");
    expect(trip!.rows.map((r) => r.enrolmentId)).toEqual([later]);
  });

  it("waits for a bus somebody holds, and lets them write a note about the child meanwhile", async () => {
    const now = await child();
    const { busId, routeId } = await line([baniyas]);
    await place(now, routeId);
    const form = await send(now, baniyas);
    let approval!: ReturnType<typeof approve>;
    await withActor(SUPER, "test", async (tx) => {
      await lockBuses(tx, [busId]);
      approval = approve(form);
      expect(await waiterFor(sql`locktype = 'transactionid'`)).not.toBeNull();
      await note(tx, { id: SUPER }, [now], "Pick-up order 1, before it was 2");
    });
    expect(await placeRows((await approval).id)).toMatchObject([{ routeId }]);
  });

  it("gives no place when the trip is full on next year's days", async () => {
    const now = await child();
    const { routeId } = await line([baniyas], 1);
    await place(now, routeId);
    const other = await nextYear(await pupil(a.id), a, { areaId: baniyas });
    await place(other, routeId);
    await notAssigned(await nextOf(now), "This year's trip is full");
  });

  it("gives no place in another area, and names this year's", async () => {
    const now = await child();
    await place(now, (await line([baniyas, wathba])).routeId);
    await notAssigned(await nextOf(now, wathba), "New area", "Baniyas");
  });

  it("says why for one without a bus to the year's end, or from the other institution", async () => {
    clock("2027-10-10");
    await notAssigned(await nextOf(await pupil(a.id)), "Had no bus this year");

    const stopped = await child();
    await place(stopped, (await line([baniyas])).routeId);
    expect(code(await stop(stopped))).toBe("ok");
    await notAssigned(await nextOf(stopped), "Stopped this year");

    const moved = await rider(b.id, b.areas.Baniyas!);
    await notAssigned(await nextOf(moved), expect.stringMatching(/^New at Example TNA/));
  });

  it("says New student, and whether the family is new", async () => {
    clock("2027-10-10");
    const brother = await pupil(a.id);
    const email = `brother-${Date.now()}@example.com`;
    await db().execute(sql`update family set login_email = ${email} where id =
      (select s.family_id from student s join enrolment e on e.student_id = s.id where e.id = ${brother})`);
    for (const [over, newFamily] of [
      [{}, true],
      [{ email }, false],
    ] as const) {
      const id = await f.submit({
        institutionId: a.id,
        year: "2028-2029",
        areaId: baniyas,
        transportOptIn: "yes",
        pickupPoint: "Old gate",
        ...over,
      });
      const later = await approve({ id, no: `NEW-${crypto.randomUUID().slice(0, 13).toUpperCase()}` });
      expect(await listed(later.id)).toMatchObject({ place: null, why: "New student", was: null, newFamily });
    }
  });

  it("lists neither one without transport nor one not approved for next year", async () => {
    const without = await child();
    const later = await nextOf(without, baniyas, "no");
    const waiting = await child();
    await send(waiting, baniyas);
    expect(await listed(later)).toBeUndefined();
    const year = (await yearsOf([a.id])).find((y) => y.id === a.next)!;
    const [{ studentId }] = await db().select().from(enrolment).where(eq(enrolment.id, waiting));
    expect((await nextYearStudents(year)).map((c) => c.studentId)).not.toContain(studentId);
  });
});
