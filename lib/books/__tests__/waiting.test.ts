import { describe, expect, it } from "vitest";
import { byDay, oldest, payoutLines, suggested, type Waiting, netOf, shareFee } from "../waiting";

const TODAY = "2027-10-14";
const wait = (item: string, key: Waiting["key"], day: string, aed: number, reference: string | null = null): Waiting => ({ item, key, day, no: `RLC-${item}`, reference, fils: aed * 100 }); // prettier-ignore
// the wireframe's A5
const ALL = [
  wait("0385", "nomod_waiting", "2027-10-05", 2100),
  wait("0386", "nomod_waiting", "2027-10-05", 2100),
  wait("0387", "nomod_waiting", "2027-10-05", 2100),
  wait("0391", "cheque_waiting", "2027-10-07", 2100, "000123"),
  wait("0405", "card_waiting", "2027-10-11", 2100),
  wait("0406", "card_waiting", "2027-10-11", 2100),
  wait("0407", "nomod_waiting", "2027-10-12", 2100),
  wait("0410", "card_waiting", "2027-10-13", 2625),
  wait("0414", "nomod_waiting", "2027-10-13", 2100),
];
const of = (key: Waiting["key"]) => ALL.filter((w) => w.key === key);

describe("money on its way (A5)", () => {
  it("totals each kind with its oldest, and red is after 5 days, never for a cheque", () => {
    expect(oldest(of("card_waiting"), TODAY)).toEqual({ fils: 6825_00, days: 3, late: false });
    expect(oldest(of("nomod_waiting"), TODAY)).toEqual({ fils: 10_500_00, days: 9, late: true });
    expect(oldest(of("cheque_waiting"), TODAY)).toEqual({ fils: 2100_00, days: 7, late: false });
    expect(oldest([], TODAY)).toEqual({ fils: 0, days: null, late: false });
    expect(oldest([wait("1", "card_waiting", "2027-10-09", 1)], TODAY).late).toBe(false);
  });

  it("is a row a day and kind, a cheque by itself", () => {
    expect(byDay(ALL, TODAY).map((r) => [r.day, r.key, r.receipts, r.fils / 100, r.days])).toEqual([
      ["2027-10-05", "nomod_waiting", "3 receipts", 6300, 9],
      ["2027-10-07", "cheque_waiting", "RLC-0391, cheque 000123", 2100, 7],
      ["2027-10-11", "card_waiting", "2 receipts", 4200, 3],
      ["2027-10-12", "nomod_waiting", "1 receipt", 2100, 2],
      ["2027-10-13", "card_waiting", "1 receipt", 2625, 1],
      ["2027-10-13", "nomod_waiting", "1 receipt", 2100, 1],
    ]);
    const cancelled = wait("0301", "card_waiting", "2027-10-11", -1050);
    expect(byDay([...of("card_waiting"), cancelled], TODAY)[1].receipts).toBe("1 receipt cancelled after its payout");
  });

  it("suggests the payments of the oldest day, with what the next payout takes back", () => {
    const back = wait("0301", "card_waiting", "2027-10-13", -1050);
    expect(suggested([...of("card_waiting"), back])).toEqual(["0405", "0406", "0301"]);
    expect(suggested(of("cheque_waiting"))).toEqual(["0391"]);
    expect(suggested([])).toEqual([]);
  });
});

describe("settling", () => {
  const BANK = { account: "bank" };
  const [a, b] = of("card_waiting");
  it("books what is missing as the provider's fee", () =>
    expect(payoutLines("card_waiting", [a, b], 4137_00, BANK)).toEqual([
      { at: BANK, fils: 4137_00 },
      { at: { key: "card_fees" }, fils: 63_00 },
      { at: { item: "0405" }, fils: -2100_00 },
      { at: { item: "0406" }, fils: -2100_00 },
    ]));
  it("refuses more than the payments come to, and a cheque that does not come in full", () => {
    expect(payoutLines("card_waiting", [a], 2100_01, BANK)).toBeNull();
    expect(payoutLines("cheque_waiting", of("cheque_waiting"), 2099_00, BANK)).toBeNull();
    expect(payoutLines("cheque_waiting", of("cheque_waiting"), 2100_00, BANK)).toHaveLength(2);
  });
  it("settles payments and what is taken back when they come to nothing, and only then for nothing", () => {
    const back = wait("0301", "card_waiting", "2027-10-11", -2100);
    expect(payoutLines("card_waiting", [a, back], 0, BANK)).toEqual([
      { at: { item: "0405" }, fils: -2100_00 },
      { at: { item: "0301" }, fils: 2100_00 },
    ]);
    expect(payoutLines("card_waiting", [a], 0, BANK)).toBeNull();
  });
  it("takes a cheque that came back after it cleared out of the bank again", () =>
    expect(payoutLines("cheque_waiting", [wait("0391", "cheque_waiting", TODAY, -2100)], -2100_00, BANK)).toEqual([
      { at: BANK, fils: -2100_00 },
      { at: { item: "0391" }, fils: 2100_00 },
    ]));
  it("keeps a payout that matches nothing in To check, with its note", () => {
    expect(payoutLines("nomod_waiting", [], 315_00, BANK)).toBeNull();
    expect(payoutLines("nomod_waiting", [], 0, BANK, "asked")).toBeNull();
    expect(payoutLines("cheque_waiting", [], 315_00, BANK, "asked")).toBeNull();
    expect(payoutLines("nomod_waiting", [], 315_00, { item: "x" }, "asked")).toBeNull(); // it is in To check already
    expect(payoutLines("nomod_waiting", [], 315_00, BANK, "Asked Nomod support")).toEqual([
      { at: BANK, fils: 315_00 },
      { at: { opens: { key: "to_check", what: "Nomod payout", note: "Asked Nomod support" } }, fils: -315_00 },
    ]);
  });
});

describe("Nomod's fee", () => {
  it("is shared over an online payment's children in proportion, the remainder to the last, and always adds up", () => {
    expect(shareFee(858, [1800])).toEqual([858]);
    expect(shareFee(858, [930, 870])).toEqual([443, 415]);
    expect(shareFee(100, [1, 1, 1])).toEqual([33, 33, 34]);
    for (const fee of [0, 1, 99, 100, 857, 12345])
      for (const amounts of [
        [1, 2],
        [930, 870, 540],
        [9999999, 1],
        [3, 3, 3, 3, 3, 3, 3],
      ]) {
        const shares = shareFee(fee, amounts);
        expect(shares.reduce((a, b) => a + b, 0)).toBe(fee);
        expect(shares.every((x) => x >= 0)).toBe(true);
      }
  });
  it("offers the ticked payments less the fees known, counting the others whole", () => {
    const w = (fils: number, feeFils: number | null) => ({
      item: "i",
      key: "nomod_waiting" as const,
      day: "2027-10-01",
      no: "n",
      reference: null,
      fils,
      feeFils,
    });
    expect(netOf([w(93000, 443), w(87000, 415), w(5000, null)])).toEqual({ fils: 185000 - 858, unknown: 1 });
    expect(netOf([w(5000, null)])).toEqual({ fils: null, unknown: 1 });
    expect(netOf([])).toEqual({ fils: null, unknown: 0 });
  });
});
