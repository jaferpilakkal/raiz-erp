import "./setup";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { feeFingerprint } from "@/lib/applications/fee-plan";
import { db } from "@/lib/db/client";
import {
  application,
  area,
  bus,
  busInstitution,
  busPlace,
  busRoute,
  busRouteArea,
  enrolment,
  feePlanLine,
  transportRate,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { approveApplication } from "@/lib/workflows/approve";
import { correctApplication } from "@/lib/workflows/correct";
import { saveTransport } from "@/lib/workflows/masters";
import { areaId, broken, code, fixtures, gradeId, OFFICER, RLC, row, RZG, view, YEAR_RZG } from "./forms";
import { SUPER } from "./books";
import { addBus, addRoute, placeRows } from "./riders";
import { ten } from "@/tests/factories";

// M13 task 1: a frozen plan can hold one transport line per area; both read back and a correction keeps both.
const f = fixtures(`m13transport-${Date.now()}`);
afterAll(f.cleanup);

const lines = async (id: string) => {
  const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
  return db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e.feePlanId));
};
const transportKeys = async (id: string) =>
  (await view(id)).result!.lines.filter((l) => l.kind === "transport").map((l) => [l.key, l.area, l.annual]);

describe("transport by area (plan M13 decision 1)", () => {
  it("a frozen plan with two transport rows reads both back, and a grade correction keeps both areas", async () => {
    const id = await f.submit({ transportOptIn: "yes" });
    await f.confirm(id);
    const v = await view(id);
    expect(
      code(
        await approveApplication(OFFICER, id, {
          seen: { version: v.plan?.version ?? 0, fees: feeFingerprint(v.result!) },
        }),
      ),
    ).toBe("ok");
    const [first] = (await lines(id)).filter((l) => l.kind === "transport");
    const wathba = await areaId("Al Wathba");
    // Baniyas Apr–Jun, Al Wathba from September: the second row is inserted directly with its own area
    await withActor(OFFICER, "test", async (tx) => {
      await tx
        .update(feePlanLine)
        .set({ monthMask: ten(0b0000000111) })
        .where(eq(feePlanLine.id, first.id));
      await tx.insert(feePlanLine).values({
        feePlanId: first.feePlanId,
        kind: "transport",
        areaId: wathba,
        label: "Transportation fee",
        chargeBasis: "monthly",
        amount: 380,
        standardAmount: 380,
        sortOrder: 99,
        monthMask: ten(0b1111111000),
      });
    });
    const expected = [
      ["transport", "Baniyas", 990],
      [`transport:${wathba}`, "Al Wathba", 2660],
    ];
    expect(await transportKeys(id)).toEqual(expected);

    const a = await row(id);
    const input = {
      version: a.version,
      gradeId: await gradeId("GRADE-6"),
      admissionType: a.admissionType,
      admissionDate: a.admissionDate!, // an approved form has its confirmed date
    };
    const preview = await correctApplication(OFFICER, id, { ...input, seen: null });
    expect(code(preview)).toBe("check_fees");
    const seen = (preview as { error: { preview: { fees: string } } }).error.preview.fees;
    expect(code(await correctApplication(OFFICER, id, { ...input, seen }))).toBe("ok");
    // both areas survive; the ticks follow the admission date today (keeping them is M13 task 7)
    expect((await transportKeys(id)).map((t) => t.slice(0, 2))).toEqual(expected.map((t) => t.slice(0, 2)));
    const stored = (await lines(id)).filter((l) => l.kind === "transport");
    expect(stored.map((l) => l.areaId).sort()).toEqual([first.areaId, wathba].sort());
  });
  it("a re-freeze keeps the first transport row's own area, not the form's (review of tasks 1-2)", async () => {
    const id = await f.submit({ transportOptIn: "no" });
    await f.confirm(id);
    const v = await view(id);
    expect(
      code(
        await approveApplication(OFFICER, id, {
          seen: { version: v.plan?.version ?? 0, fees: feeFingerprint(v.result!) },
        }),
      ),
    ).toBe("ok");
    const [tuition] = (await lines(id)).filter((l) => l.kind === "tuition");
    const wathba = await areaId("Al Wathba");
    expect((await row(id)).areaId).not.toBe(wathba);
    // the plan's only transport row, added later for another area than the form's (F2's + Add fee, task 4)
    await withActor(OFFICER, "test", async (tx) => {
      await tx.insert(feePlanLine).values({
        feePlanId: tuition.feePlanId,
        kind: "transport",
        areaId: wathba,
        label: "Transportation fee",
        chargeBasis: "monthly",
        amount: 380,
        standardAmount: 380,
        sortOrder: 99,
        monthMask: ten(0b1111111000),
      });
    });
    const a = await row(id);
    const input = {
      version: a.version,
      gradeId: await gradeId("GRADE-6"),
      admissionType: a.admissionType,
      admissionDate: a.admissionDate!,
    };
    const preview = await correctApplication(OFFICER, id, { ...input, seen: null });
    const seen = (preview as { error: { preview: { fees: string } } }).error.preview.fees;
    expect(code(await correctApplication(OFFICER, id, { ...input, seen }))).toBe("ok");
    const stored = (await lines(id)).filter((l) => l.kind === "transport");
    expect(stored.map((l) => l.areaId)).toEqual([wathba]);
    expect((await transportKeys(id)).map((t) => t.slice(0, 2))).toEqual([["transport", "Al Wathba"]]);
  });
});

// Stage 3 task 4.6, gap 14: a corrected admission date moves the bus months, and nobody gains one they did not ride.
describe("a corrected admission date and the bus months", () => {
  const [APR, SEP_OCT, NOV_MAR] = [ten(0b0000000111), ten(0b0000011000), ten(0b1111100000)];
  const ALL = ten(1023);
  const SEP_MAR = SEP_OCT | NOV_MAR;

  /** An approved child who rides from Baniyas, the form's admission date corrected to `date`. */
  async function rides(date: string) {
    const id = await f.submit({ transportOptIn: "yes" });
    await f.confirm(id);
    const v = await view(id);
    const seen = { version: v.plan?.version ?? 0, fees: feeFingerprint(v.result!) };
    expect(code(await approveApplication(OFFICER, id, { seen }))).toBe("ok");
    await dated(id, date);
    return id;
  }
  /** Officer confirms: the date, with the new fees ticked when a figure moves. */
  async function dated(id: string, admissionDate: string) {
    const a = await row(id);
    const input = { version: a.version, gradeId: a.gradeId, admissionType: a.admissionType, admissionDate };
    let r = await correctApplication(OFFICER, id, { ...input, seen: null });
    if (!r.ok && r.error.code === "check_fees")
      r = await correctApplication(OFFICER, id, { ...input, seen: r.error.preview!.fees });
    expect(code(r)).toBe("ok");
  }
  /** The plan's transport lines as Transportation left them: Baniyas, and Al Wathba when given. */
  async function set(id: string, first: { monthMask: number; isRemoved?: boolean }, second?: number) {
    const [t] = (await lines(id)).filter((l) => l.kind === "transport");
    await withActor(OFFICER, "test", async (tx) => {
      await tx.update(feePlanLine).set(first).where(eq(feePlanLine.id, t!.id));
      if (second !== undefined)
        await tx.insert(feePlanLine).values({
          ...t!,
          id: undefined,
          areaId: await areaId("Al Wathba"),
          amount: 380,
          standardAmount: 380,
          sortOrder: 99,
          monthMask: second,
        });
    });
  }
  const months = async (id: string) =>
    (await lines(id))
      .filter((l) => l.kind === "transport")
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((l) => l.monthMask);
  const tuition = async (id: string) => (await lines(id)).find((l) => l.kind === "tuition")!.monthMask;

  it("a later date takes the earlier months off every line; an earlier one adds them to the old join month's alone", async () => {
    const id = await rides("2027-04-01");
    await set(id, { monthMask: APR | SEP_OCT }, NOV_MAR);
    await dated(id, "2027-09-01");
    expect(await months(id)).toEqual([SEP_OCT, NOV_MAR]);
    await dated(id, "2027-04-01");
    expect(await months(id)).toEqual([APR | SEP_OCT, NOV_MAR]); // two areas at once: April to June ridden once
    await dated(id, "2027-11-15");
    expect(await months(id)).toEqual([0, NOV_MAR]);
  }, 60_000);

  it.each([
    ["a child added to the bus in November", { monthMask: NOV_MAR }],
    ["one who never rode", { monthMask: 0 }],
    ["a line taken off", { monthMask: SEP_MAR, isRemoved: true }],
  ])(
    "an earlier date bills %s no bus month",
    async (_, line) => {
      const id = await rides("2027-09-01");
      await set(id, line);
      await dated(id, "2027-04-01");
      expect(await months(id)).toEqual([line.monthMask]);
      expect(await tuition(id)).toBe(ALL); // the other fees did move
    },
    60_000,
  );

  it("a place not begun starts with the new first month, and a later move of it is left where it is", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T08:00:00Z") }); // before the year
    const id = await rides("2027-04-01");
    const [e] = await db().select().from(enrolment).where(eq(enrolment.applicationId, id));
    const home = await areaId("Baniyas");
    const busId = await addBus([RLC]);
    const routeId = await addRoute(RLC, busId, [home]);
    const at = { enrolmentId: e!.id, institutionId: RLC, academicYearId: e!.academicYearId, routeId, areaId: home };
    try {
      await db()
        .insert(busPlace)
        .values([
          { ...at, position: 1, firstDay: "2027-04-01", lastDay: "2027-10-31", addedBy: SUPER },
          { ...at, position: 1, firstDay: "2027-11-01", addedBy: SUPER },
        ]);
      const days = async () => (await placeRows(e!.id)).map((p) => [p.firstDay, p.lastDay, !!p.cancelledAt]);
      await dated(id, "2027-09-01");
      expect(await days()).toEqual([
        ["2027-09-01", "2027-10-31", false],
        ["2027-11-01", null, false],
      ]);
      await dated(id, "2027-04-01");
      expect(await days()).toEqual([
        ["2027-04-01", "2027-10-31", false],
        ["2027-11-01", null, false],
      ]);
      await dated(id, "2027-11-15"); // past the first place's last day: it never begins
      expect((await days()).map((d) => [d[0], d[2]])).toEqual([
        ["2027-04-01", true],
        ["2027-11-01", false],
      ]);
    } finally {
      vi.useRealTimers();
      await db().transaction(async (tx) => {
        await tx.execute(sql`set local session_replication_role = replica`); // never deleted by the app
        await tx.delete(busPlace).where(inArray(busPlace.enrolmentId, [e!.id]));
        await tx.delete(busRouteArea).where(eq(busRouteArea.routeId, routeId));
        await tx.delete(busRoute).where(eq(busRoute.id, routeId));
        await tx.delete(busInstitution).where(eq(busInstitution.busId, busId));
        await tx.delete(bus).where(eq(bus.id, busId));
      });
    }
  }, 60_000);
});

describe("each institution's own areas (ADR-048; A3)", () => {
  it("an area added at one is not at the other, and a child of the other cannot hold it", async () => {
    const newArea = { name: `Own area ${Date.now()}`, monthly: 300 };
    expect(await saveTransport(SUPER, { institutionId: RZG, academicYearId: YEAR_RZG, monthly: {}, newArea })).toEqual({
      ok: true,
    });
    const made = await db().select().from(area).where(eq(area.name, newArea.name));
    try {
      expect(made.map((a) => a.institutionId)).toEqual([RZG]);
      const id = await f.submit(); // Raiz Learning Centre's
      const hold = (areaId: string) => broken(db().update(application).set({ areaId }).where(eq(application.id, id)));
      expect(await hold(made[0]!.id)).toBe("application_area_fk");
      expect(await hold(await areaId("Baniyas", RZG))).toBe("application_area_fk"); // the same name is another area
      expect(await hold(await areaId("Al Wathba", RLC))).toBe("");
    } finally {
      await db().delete(transportRate).where(eq(transportRate.areaId, made[0]!.id));
      await db().delete(area).where(eq(area.id, made[0]!.id));
    }
  });
});
