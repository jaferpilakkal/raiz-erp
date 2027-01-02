import { describe, expect, it } from "vitest";
import { boxRows, collectorRows, differenceText, stillCounted, type BoxMove, type Received } from "../day";

const move = (kind: BoxMove["kind"], aed: number, what = "", other: string | null = null): BoxMove => ({ kind, what, other, fils: aed * 100 }); // prettier-ignore

describe("what a cash box should hold (A4)", () => {
  it("is the wireframe's 13 October: the morning, the fees, what was spent and what went to the bank", () => {
    const rows = boxRows(28_962_00, [
      move("fee", 2100),
      move("expense", -84, "drinking water"),
      move("fee", 2100),
      move("transfer", -20_000, "Transfer", "Example Bank"),
      move("fee", 1575),
    ]);
    expect(rows).toEqual([
      { label: "Opening balance", fils: 28_962_00 },
      { label: "Cash received: 3 fee payments", fils: 5775_00 },
      { label: "Cash spent: drinking water", fils: -84_00 },
      { label: "Taken to Example Bank", fils: -20_000_00 },
    ]);
    expect(rows.reduce((sum, r) => sum + r.fils, 0)).toBe(14_653_00);
  });

  it("says whom money was given to, not that it was spent (design §6.2)", () => {
    const rows = boxRows(0, [{ ...move("to_person", -500, "School buying", "Advances to people"), who: "Khalid Example" }]); // prettier-ignore
    expect(rows[1]).toEqual({ label: "Given to Khalid Example", fils: -500_00 });
  });

  it("names the rest: refunds, cancelled receipts, money in, a reversal, the opening balance", () => {
    expect(
      boxRows(0, [
        move("opening", 2000, "Opening balances"),
        move("refund", -525),
        move("fee_cancel", -1260),
        move("other_income", 300, "Hall hire"),
        move("transfer", 500, "Transfer", "Example Bank"),
        move("reversal", 84, "drinking water"),
        move("fee", 100),
      ]).map((r) => [r.label, r.fils / 100]),
    ).toEqual([
      ["Opening balance", 0],
      ["Cash received: 1 fee payment", 100],
      ["Cash paid back: 1 refund", -525],
      ["Cash paid back: 1 cancelled receipt", -1260],
      ["Opening balances", 2000],
      ["Cash received: Hall hire", 300],
      ["Taken from Example Bank", 500],
      ["Reversed: drinking water", 84],
    ]);
  });
});

it("says a difference in words", () => {
  expect([-50_00, 0, 25].map(differenceText)).toEqual(["Short 50.00", "Matches", "Over 0.25"]);
});

describe("each collector's receipts by mode", () => {
  it("sums what each took, and says which modes there is something to count for", () => {
    const took = (collectorId: string, collector: string, mode: Received["mode"], aed: number) => ({ collectorId, collector, mode, fils: aed * 100 }); // prettier-ignore
    expect(
      collectorRows([
        took("l", "Lina Example", "account_transfer", 3150),
        took("h", "Hana Example", "pos", 2625),
        took("h", "Hana Example", "cash", 2100),
        took("l", "Lina Example", "cash", 1575),
        took("h", "Hana Example", "cash", 2100),
      ]),
    ).toEqual([
      { key: "h cash", collectorId: "h", collector: "Hana Example", mode: "cash", fils: 4200_00, counted: true },
      { key: "h pos", collectorId: "h", collector: "Hana Example", mode: "pos", fils: 2625_00, counted: true },
      { key: "l cash", collectorId: "l", collector: "Lina Example", mode: "cash", fils: 1575_00, counted: true },
      { key: "l account_transfer", collectorId: "l", collector: "Lina Example", mode: "account_transfer", fils: 3150_00, counted: false }, // prettier-ignore
    ]);
  });
});

describe("a count sent to the super admin", () => {
  it("fills in only the boxes whose expected cash has not moved since", () => {
    const sent = { cash: { counted: 100_00, shown: 150_00 }, petty: { counted: 20_00, shown: 20_00 } };
    const boxes = [{ id: "cash", shouldHold: 350_00 }, { id: "petty", shouldHold: 20_00 }, { id: "new", shouldHold: 0 }]; // prettier-ignore
    expect(stillCounted(sent, boxes)).toEqual({ petty: sent.petty });
  });
});
