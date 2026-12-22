import { describe, expect, it } from "vitest";
import { requestChange, type Asked } from "@/lib/transport/request";

// R8, gap 16: what a request still changes on the day it is answered. A year from 1 April 2027 that bills April to June
// (bits 0 to 2) and September to March (bits 5 to 11).
const BILLED = 0b111 | (0b111_1111 << 5);
const [SEP, OCT, NOV, DEC, JAN] = [5, 6, 7, 8, 9];
const bits = (...b: number[]) => b.reduce((m, x) => m | (1 << x), 0);
const from = (bit: number) => BILLED & ~((1 << bit) - 1);

const child = {
  year: { startDate: "2027-04-01", termMonths: [0b111, 0b1111 << 5, 0b111 << 9] as [number, number, number] },
  startDate: "2027-04-01",
  ticks: BILLED,
  uses: true,
  until: null,
  status: "enrolled",
  unbilled: null,
  areaId: "a",
};
const walker = { ...child, uses: false, ticks: 0 };
const ask = (kind: Asked["kind"], months: number): Asked => ({ kind, months, areaId: kind === "start" ? "b" : null });

describe("requestChange", () => {
  it("a start: the months asked for that have not passed", () => {
    expect(requestChange(ask("start", from(OCT)), walker, "2027-10-20")?.months).toBe(from(OCT));
    expect(requestChange(ask("start", from(OCT)), walker, "2027-11-01")?.months).toBe(from(NOV));
    expect(requestChange(ask("start", bits(OCT)), walker, "2027-11-01")).toBeNull();
    expect(requestChange(ask("start", from(OCT)), child, "2027-10-20")).toBeNull(); // rides already
  });

  it("a stop: before the month asked for, or with this month once that has come", () => {
    const stop = (first: number, now: string, c = child) => requestChange(ask("stop", from(first)), c, now);
    expect(stop(DEC, "2027-10-20")).toMatchObject({ last: NOV, months: from(DEC) });
    expect(stop(DEC, "2027-12-01")).toMatchObject({ last: DEC, months: from(JAN) });
    expect(stop(NOV, "2028-03-15")).toBeNull(); // no month after this one
    expect(stop(SEP, "2027-07-20")).toMatchObject({ last: 2, months: from(SEP) }); // June, July being unbilled
    expect(stop(DEC, "2027-10-20", { ...child, until: "2027-11-30" as never })).toBeNull();
  });

  it("a stop: names every month without the bus, one skipped before too", () => {
    const skipped = { ...child, ticks: BILLED & ~bits(JAN) };
    expect(requestChange(ask("stop", from(DEC)), skipped, "2027-10-20")).toMatchObject({
      last: NOV,
      months: from(DEC),
    });
  });

  it("a stop before the first month ridden is 'never rode' while that may still be said", () => {
    const late = { ...child, ticks: from(NOV) };
    expect(requestChange(ask("stop", from(NOV)), late, "2027-10-20")).toMatchObject({ last: null, months: from(NOV) });
    expect(requestChange(ask("stop", from(NOV)), late, "2027-11-20")).toMatchObject({ last: NOV });
    expect(requestChange(ask("stop", from(0)), child, "2027-04-01")).toMatchObject({ last: 0 });
  });

  it("a skip: the coming months of those asked for that are still billed", () => {
    const skip = (months: number, now: string) => requestChange(ask("skip", months), child, now);
    expect(skip(bits(NOV, JAN), "2027-10-20")).toMatchObject({ months: bits(NOV, JAN) });
    expect(skip(bits(NOV, JAN), "2027-11-02")).toMatchObject({ months: bits(JAN), on: from(DEC) & ~bits(JAN) });
    expect(skip(bits(NOV), "2027-11-02")).toBeNull();
    expect(requestChange(ask("skip", bits(JAN)), walker, "2027-10-20")).toBeNull();
  });
});
