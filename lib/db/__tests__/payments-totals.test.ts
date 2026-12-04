import { describe, expect, it } from "vitest";
import { logTotals } from "../payments-totals";

const MODES = ["cash", "pos", "nomod"] as const;

describe("logTotals", () => {
  it("received by method has no refunds in it, and the methods less the refunds are the net", () => {
    const t = logTotals(
      [
        { kind: "payment", mode: "pos", amount: 3917 },
        { kind: "payment", mode: "nomod", amount: 3840 },
        { kind: "refund", mode: "nomod", amount: -760 },
        { kind: "payment", mode: "pos", amount: null }, // cancelled
        { kind: "cancellation", mode: "pos", amount: null },
      ],
      MODES,
    );
    expect(t.byMode).toEqual({ cash: 0, pos: 3917, nomod: 3840 });
    expect(t.refunds).toBe(760);
    expect(t.received).toBe(7757);
    expect(t.net).toBe(6997);
    expect(Object.values(t.byMode).reduce((a, b) => a + b, 0) - t.refunds).toBe(t.net);
  });
});
