import { describe, expect, it } from "vitest";
import type { FeeYear } from "@/lib/fees/terms";
import { transportChange, type BusLine } from "../change";

// April 2027, billed April to June and September to March. Prices of R3 and R4: Baniyas 330, Shamkha 480, Al Wathba 380.
const year: FeeYear = { startDate: "2027-04-01", termMonths: [7, 480, 3584] };
const ALL = 7 | 480 | 3584;
const [APR, OCT, NOV, DEC, JAN, MAR] = [0, 6, 7, 8, 9, 11];
const bits = (...of: number[]) => of.reduce((m, b) => m | (1 << b), 0);
const TO_MARCH = bits(NOV, DEC, JAN, 10, MAR);
const line = (over: Partial<BusLine> = {}): BusLine => ({
  areaId: "baniyas",
  amount: 330,
  monthMask: ALL,
  monthAmounts: null,
  skippedMask: 0,
  isRemoved: false,
  ...over,
});
const shamkha = { areaId: "shamkha", monthly: 480 };
const masks = (r: ReturnType<typeof transportChange>) =>
  Object.fromEntries(r.lines.map((l) => [l.areaId, l.isRemoved ? "removed" : l.monthMask]));

describe("the figures drawn", () => {
  it("a new area from November: +750 (R3)", () => {
    const r = transportChange(year, [line()], { kind: "area", ...shamkha, from: NOV });
    expect(r.difference).toBe(750);
    expect(r.moved).toBe(TO_MARCH);
    expect(masks(r)).toEqual({ baniyas: ALL & ~TO_MARCH, shamkha: TO_MARCH });
  });
  it("a stop after November: −1,320 (R3)", () => {
    const r = transportChange(year, [line()], { kind: "stop", last: NOV });
    expect(r.difference).toBe(-1320);
    expect(masks(r)).toEqual({ baniyas: ALL & ~bits(DEC, JAN, 10, MAR) });
  });
  it("January skipped: −330 (R3)", () => {
    const change = {
      kind: "months",
      areaId: "baniyas",
      monthly: 330,
      from: NOV,
      ticks: TO_MARCH & ~bits(JAN),
    } as const;
    expect(transportChange(year, [line()], change)).toMatchObject({ difference: -330, moved: bits(JAN) });
  });
  it("added from November: +1,900 (R4)", () => {
    const r = transportChange(year, [], { kind: "add", areaId: "wathba", monthly: 380, ticks: TO_MARCH });
    expect(r.difference).toBe(1900);
    expect(r.lines).toEqual([line({ areaId: "wathba", amount: 380, monthMask: TO_MARCH })]);
  });
});

describe("what a change keeps", () => {
  it("a month's own figure counts, and goes with the month when it is unticked", () => {
    const own = Array(12).fill(null);
    own[DEC] = 100;
    const lines = [line({ monthAmounts: own })];
    expect(transportChange(year, lines, { kind: "stop", last: NOV }).difference).toBe(-(100 + 330 * 3));
    expect(transportChange(year, lines, { kind: "area", ...shamkha, from: NOV }).difference).toBe(480 * 5 - (330 * 4 + 100)); // prettier-ignore
  });
  it("an earlier area comes back on its old line, at its old price", () => {
    const lines = [
      line({ amount: 300, monthMask: bits(APR, 1, 2) }),
      line({ areaId: "shamkha", amount: 480, monthMask: ALL & ~7 }),
    ];
    const r = transportChange(year, lines, { kind: "area", areaId: "baniyas", monthly: 330, from: NOV });
    expect(r.lines).toHaveLength(2);
    expect(r.lines[0]).toMatchObject({ amount: 300, monthMask: 7 | TO_MARCH });
    expect(r.difference).toBe(5 * (300 - 480));
  });
  it("a line taken off before approval bills again once it is ridden, only in those months", () => {
    const r = transportChange(year, [line({ isRemoved: true })], { kind: "add", areaId: "baniyas", monthly: 999, ticks: TO_MARCH }); // prettier-ignore
    expect(r.lines).toEqual([line({ monthMask: TO_MARCH })]);
    expect(r.difference).toBe(5 * 330);
  });
  it("a removed line of another area stays removed", () => {
    const lines = [line({ isRemoved: true }), line({ areaId: "shamkha", amount: 480 })];
    expect(masks(transportChange(year, lines, { kind: "stop", last: NOV })).baniyas).toBe("removed");
  });
  it("a skipped month stays skipped in a new area", () => {
    const r = transportChange(year, [line({ monthMask: ALL & ~bits(JAN) })], { kind: "area", ...shamkha, from: NOV });
    expect(masks(r).shamkha).toBe(TO_MARCH & ~bits(JAN));
    expect(r.difference).toBe(4 * 150);
  });
  it("a skipped month put back is the present area's; the other months keep their lines", () => {
    const lines = [
      line({ monthMask: bits(OCT, NOV) }),
      line({ areaId: "shamkha", amount: 480, monthMask: bits(DEC, 10, MAR) }),
    ];
    const r = transportChange(year, lines, { kind: "months", ...shamkha, from: NOV, ticks: TO_MARCH });
    expect(masks(r)).toEqual({ baniyas: bits(OCT, NOV), shamkha: bits(DEC, JAN, 10, MAR) });
    expect(r).toMatchObject({ difference: 480, moved: bits(JAN) });
  });
  it("never rode takes every month off, on every line", () => {
    const lines = [line({ monthMask: 7 }), line({ areaId: "shamkha", amount: 480, monthMask: ALL & ~7 })];
    const r = transportChange(year, lines, { kind: "stop", last: null });
    expect(masks(r)).toEqual({ baniyas: 0, shamkha: 0 });
    expect(r.difference).toBe(-(3 * 330 + 7 * 480));
  });
  it("the same area again, and a stop after the last month, move nothing", () => {
    const same = { kind: "area", areaId: "baniyas", monthly: 330, from: NOV } as const;
    expect(transportChange(year, [line()], same)).toMatchObject({ moved: 0, difference: 0 });
    expect(transportChange(year, [line()], { kind: "stop", last: MAR })).toMatchObject({ moved: 0, difference: 0 });
  });
  it("bills no month the year does not, and reads EVERY_MONTH as the year's", () => {
    const r = transportChange(year, [], { kind: "add", areaId: "wathba", monthly: 380, ticks: 2 ** 31 - 1 });
    expect(r.lines[0]!.monthMask).toBe(ALL);
    expect(transportChange(year, [line({ monthMask: 2 ** 31 - 1 })], { kind: "stop", last: null }).difference).toBe(-3300); // prettier-ignore
  });
  it("a year from September counts its months from September", () => {
    const sept: FeeYear = { startDate: "2027-09-01", termMonths: [15, 112, 896] };
    // November is the third month there
    const r = transportChange(sept, [line({ monthMask: 1023 })], { kind: "area", ...shamkha, from: 2 });
    expect(r.difference).toBe(8 * 150);
    expect(masks(r)).toEqual({ baniyas: 3, shamkha: 1020 });
  });
});

describe("a skipped month remembers its line", () => {
  const skip = (lines: BusLine[], off: number, areaId = "shamkha") =>
    transportChange(year, lines, { kind: "months", areaId, monthly: 480, from: NOV, ticks: TO_MARCH & ~off });

  it("goes back to it, at its own price, whatever begins later", () => {
    // Shamkha from January; November and January skipped, then put back
    const two = transportChange(year, [line()], { kind: "area", ...shamkha, from: JAN }).lines;
    const off = skip(two, bits(NOV, JAN));
    expect(off.difference).toBe(-330 - 480);
    const on = skip(off.lines, 0);
    expect(on.difference).toBe(330 + 480);
    expect(on.lines).toEqual(two);
  });

  it("goes to a new area with the months around it, also when all of them are skipped", () => {
    const off = skip([line()], TO_MARCH, "baniyas").lines;
    const moved = transportChange(year, off, { kind: "area", ...shamkha, from: JAN });
    expect(moved).toMatchObject({ moved: 0, difference: 0 });
    expect(moved.lines.map((l) => [l.areaId, l.skippedMask])).toEqual([
      ["baniyas", bits(NOV, DEC)],
      ["shamkha", bits(JAN, 10, MAR)],
    ]);
    expect(skip(moved.lines, 0).difference).toBe(2 * 330 + 3 * 480);
  });

  it("follows two changes to come, each to its own month", () => {
    const three = [
      { kind: "area", ...shamkha, from: NOV } as const,
      { kind: "area", areaId: "wathba", monthly: 380, from: JAN } as const,
    ].reduce((lines, c) => transportChange(year, lines, c).lines, [line()]);
    const off = skip(three, bits(NOV, DEC, JAN), "wathba").lines;
    expect(skip(off, 0, "wathba").difference).toBe(2 * 480 + 380);
  });

  it("is forgotten by a stop and by adding the child again", () => {
    const off = skip([line()], bits(NOV, JAN), "baniyas").lines;
    expect(transportChange(year, off, { kind: "stop", last: NOV }).lines[0]!.skippedMask).toBe(bits(NOV));
    const again = { kind: "add", areaId: "baniyas", monthly: 330, ticks: TO_MARCH } as const;
    expect(transportChange(year, off, again).lines[0]).toMatchObject({ monthMask: ALL, skippedMask: 0 });
  });
});
