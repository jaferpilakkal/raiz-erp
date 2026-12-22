import { describe, expect, it } from "vitest";
import { EVERY_MONTH, type FeeYear } from "@/lib/fees/terms";
import { transportFacts, type TransportLine } from "../facts";

// April 2027; billed April to June and September to March, as the migration's filling is tried on.
const year: FeeYear = { startDate: "2027-04-01", termMonths: [7, 480, 3584] };
const line = (over: Partial<TransportLine> = {}): TransportLine => ({
  kind: "transport",
  areaId: "a",
  monthMask: EVERY_MONTH,
  untickedMask: null,
  isRemoved: false,
  ...over,
});
const to = (bit: number) => 2 ** (bit + 1) - 1;

describe("a child's transport for the year, from the plan's transport lines", () => {
  it("one area billed all year runs to the year's end", () => {
    expect(transportFacts(year, [line()])).toEqual({ areaId: "a", transportOptIn: true, transportUntil: null });
  });

  it("of two areas, the one ridden last", () => {
    const lines = [line({ monthMask: to(8) }), line({ areaId: "b", monthMask: 3584 })];
    expect(transportFacts(year, lines)).toMatchObject({ areaId: "b", transportUntil: null });
    expect(transportFacts(year, [...lines].reverse())).toMatchObject({ areaId: "b" });
  });

  it("two areas that end in the same month: the lower id, whichever comes first", () => {
    const lines = [line({ areaId: "b" }), line({ areaId: "a" })];
    expect(transportFacts(year, lines)?.areaId).toBe("a");
  });

  it("ticks that end early give the last day of that month, into the next calendar year too", () => {
    expect(transportFacts(year, [line({ monthMask: to(7) })])?.transportUntil).toBe("2027-11-30");
    expect(transportFacts(year, [line({ monthMask: to(10) })])?.transportUntil).toBe("2028-02-29");
    expect(transportFacts(year, [line({ monthMask: 1 })])?.transportUntil).toBe("2027-04-30");
  });

  it("a skipped month before the last one is no stop", () => {
    expect(transportFacts(year, [line({ monthMask: EVERY_MONTH & ~(1 << 7) })])?.transportUntil).toBeNull();
  });

  it("the months a withdrawal took off count as ticked", () => {
    const withdrawn = line({ monthMask: to(7), untickedMask: 3584 | 256 });
    expect(transportFacts(year, [withdrawn])?.transportUntil).toBeNull();
  });

  it("says nothing without a billed line: the enrolment keeps what it has", () => {
    expect(transportFacts(year, [])).toBeNull();
    expect(transportFacts(year, [line({ monthMask: 0 })])).toBeNull();
    expect(transportFacts(year, [line({ monthMask: 8 | 16 })])).toBeNull(); // July and August are not billed
    expect(transportFacts(year, [line({ isRemoved: true })])).toBeNull();
    expect(transportFacts(year, [line({ kind: "tuition", areaId: null })])).toBeNull();
  });
});
