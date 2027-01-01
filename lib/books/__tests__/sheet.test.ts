import { describe, expect, it } from "vitest";
import { partsOf, rowsOf, sheetOf, shown, transferOf, type Cols, type Moved, type Transaction } from "../sheet";

const sum = (c: Cols) => c[0] + c[1] + c[2];
const moved = (m: Partial<Moved>): Moved => ({ id: "1", day: "2027-01-13", cols: [0, 0, 0], income: 0, expenses: 0, into: 0, ...m }); // prettier-ignore
/** The rows that hold something. */
const rows = (m: Partial<Moved>) => Object.fromEntries(Object.entries(rowsOf(moved(m))).filter(([, c]) => c.some(Boolean))); // prettier-ignore

describe("which row and column each part of an entry stands in (design README §1)", () => {
  it("a payout: its charges an expense where the money waited, the rest a transfer to the bank", () => {
    expect(rows({ cols: [0, 4940, -5000], expenses: 60 })).toEqual({ expenses: [0, 0, -60], transfers: [0, 4940, -4940] }); // prettier-ignore
  });
  it("its reversal mirrors it", () => {
    expect(rows({ cols: [0, -4940, 5000], expenses: -60 })).toEqual({ expenses: [0, 0, 60], transfers: [0, -4940, 4940] }); // prettier-ignore
  });
  it("salaries less an advance: the whole salary an expense, the advance taken back plus under Other (the owner, 1 Jan 2027)", () => {
    expect(rows({ cols: [0, -9200, 0], expenses: 10000 })).toEqual({ expenses: [0, -10000, 0], other: [0, 800, 0] });
  });
  it("cash to the bank is a transfer alone, an advance given out Other alone", () => {
    expect(rows({ cols: [-5000, 5000, 0] })).toEqual({ transfers: [-5000, 5000, 0] });
    expect(rows({ cols: [0, -800, 0] })).toEqual({ other: [0, -800, 0] });
  });
  it("income and expenses that moved no money stand in Cash and cancel out", () => {
    expect(rows({ cols: [0, 0, 0], income: 100, expenses: 100 })).toEqual({ income: [100, 0, 0], expenses: [-100, 0, 0] }); // prettier-ignore
  });
  it("an expense paid partly from cash and partly from the bank stands in both", () => {
    expect(rows({ cols: [-200, -50, 0], expenses: 250 })).toEqual({ expenses: [-200, -50, 0] });
  });
  it("whatever moved, the rows add up to it and the transfers to nothing, and a reversal is the opposite", () => {
    let seed = 7;
    const any = () => ((seed = (seed * 16807) % 2147483647) % 2001) - 1000;
    for (let i = 0; i < 1000; i++) {
      const cols: Cols = [any(), any(), i % 3 ? any() : 0];
      const [income, expenses] = [i % 2 ? any() : 0, i % 5 ? any() : 0];
      const r = rowsOf(moved({ cols, income, expenses }));
      expect([0, 1, 2].map((n) => Object.values(r).reduce((t, c) => t + c[n]!, 0))).toEqual(cols);
      expect([sum(r.income), sum(r.expenses), sum(r.transfers)]).toEqual([income, 0 - expenses, 0]);
      const back = rowsOf(moved({ cols: cols.map((c) => 0 - c) as Cols, income: 0 - income, expenses: 0 - expenses }));
      for (const row of Object.keys(r) as (keyof typeof r)[]) expect(back[row]).toEqual(r[row].map((c) => 0 - c));
    }
  });
});

describe("the amount a transaction shows under Transfers", () => {
  const moves = (m: Partial<Moved>) => transferOf(moved(m));
  it("what reached the other account, also when both are in one column or it is taken back", () => {
    expect(moves({ cols: [-5000, 5000, 0], into: 5000 })).toBe(5000);
    expect(moves({ cols: [0, 0, 0], into: 500 })).toBe(500); // cash in hand to petty cash
    expect(moves({ cols: [0, 4940, -5000], expenses: 60, into: 4940 })).toBe(4940);
    expect(moves({ cols: [0, -4940, 5000], expenses: -60, into: 5000 })).toBe(4940);
  });
  it("nothing for money that came in or went out", () => {
    expect(moves({ cols: [1500, 0, 0], income: 1500, into: 1500 })).toBe(0);
    expect(moves({ cols: [0, -9200, 0], expenses: 10000 })).toBe(0);
    expect(moves({ cols: [0, 2000, 0], into: 2000 })).toBe(0); // a deposit taken
    expect(moves({ cols: [0, 0, 0], income: 100, expenses: 100 })).toBe(0);
  });
});

describe("a sheet", () => {
  // the owner's example: 500 given to a person on the first day, a bill of 250 and 250 brought back on the third
  const all = [
    moved({ id: "a", day: "2027-01-01", cols: [0, 0, 0], into: 500 }),
    moved({ id: "b", day: "2027-01-03", cols: [-250, 0, 0], expenses: 250 }),
    moved({ id: "c", day: "2027-01-03", cols: [0, 0, 0], into: 250 }),
  ];
  const on = (day: string) => all.filter((m) => m.day === day);

  it("money given to a person stays in Cash until it is spent", () => {
    expect(sheetOf([10000, 0, 0], on("2027-01-01"), [10000, 0, 0])).toMatchObject({ rows: { expenses: [0, 0, 0] }, closing: [10000, 0, 0], difference: 0 }); // prettier-ignore
    expect(sheetOf([10000, 0, 0], on("2027-01-03"), [9750, 0, 0])).toMatchObject({ rows: { expenses: [-250, 0, 0] }, closing: [9750, 0, 0], difference: 0 }); // prettier-ignore
  });
  it("shows what the movements do not explain, also where two columns hide each other", () => {
    expect(sheetOf([10000, 0, 0], all, [9751, 0, 0]).difference).toBe(1);
    expect(sheetOf([10000, 0, 0], all, [9749, 1, 0]).difference).toBe(2);
  });
  it("by day: the days on which something moved, each opening where the one before closed", () => {
    expect(partsOf(10000, all.slice(1), "day", "2027-01-01", "2027-01-31")).toEqual([
      { key: "2027-01-03", opening: 10000, income: 0, expenses: 250, other: 0, closing: 9750 },
    ]);
    const days = partsOf(10000, [...all, moved({ day: "2027-01-02", cols: [0, 300, 0], income: 300 })], "day", "2027-01-01", "2027-01-31"); // prettier-ignore
    expect(days.map((d) => [d.key, d.opening, d.closing])).toEqual([
      ["2027-01-01", 10000, 10000],
      ["2027-01-02", 10000, 10300],
      ["2027-01-03", 10300, 10050],
    ]);
  });
  it("by month: every month of the time, a quiet one too", () => {
    const months = partsOf(500, [moved({ day: "2027-01-31", cols: [0, -800, 0] })], "month", "2026-12-15", "2027-02-10"); // prettier-ignore
    expect(months).toEqual([
      { key: "2026-12", opening: 500, income: 0, expenses: 0, other: 0, closing: 500 },
      { key: "2027-01", opening: 500, income: 0, expenses: 0, other: -800, closing: -300 },
      { key: "2027-02", opening: -300, income: 0, expenses: 0, other: 0, closing: -300 },
    ]);
  });
});

describe("the day's transactions, as the filter shows them", () => {
  const t = (id: string, amounts: Partial<Transaction>): Transaction => ({ id, type: "", reference: "", particulars: "", mode: "", income: null, expenses: null, other: null, transfers: null, ...amounts }); // prettier-ignore
  const all = [
    t("fee", { income: 1500 }),
    t("light bulbs", { expenses: 250 }),
    t("settlement", { expenses: 60, transfers: 4940 }),
    t("deposit", { transfers: 5000 }),
    t("advance", { other: -800 }),
  ];
  const see = (show?: Parameters<typeof shown>[1]) => shown(all, show);

  it("all of them, with the four amounts", () => {
    expect(see().title).toBe("Transactions");
    expect(see().columns).toEqual(["income", "expenses", "other", "transfers"]);
    expect(see().totals).toEqual({ income: 1500, expenses: 310, other: -800, transfers: 9940 });
    expect(see().rows).toHaveLength(5);
  });
  it("one kind, with its amount alone: a settlement under Expenses and under Transfers", () => {
    expect(see("expenses").title).toBe("Expenses");
    expect(see("expenses").columns).toEqual(["expenses"]);
    expect(see("expenses").rows.map((r) => r.id)).toEqual(["light bulbs", "settlement"]);
    expect(see("transfers").rows.map((r) => r.id)).toEqual(["settlement", "deposit"]);
    expect(see("transfers").totals.transfers).toBe(9940);
    expect(see("other").title).toBe("Other transactions");
  });
});
