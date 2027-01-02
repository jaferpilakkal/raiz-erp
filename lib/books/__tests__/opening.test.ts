import { describe, expect, it } from "vitest";
import { advancesOn, canHold, ownText, salariesOf, type PaidAdvance } from "../opening";

describe("the advances on the opening list (DR-65)", () => {
  const parts = [
    { on: "2027-11-28", fils: 300_00 },
    { on: "2027-12-28", fils: 300_00 },
  ];
  const paid = (fils: number, paidOn = "2027-11-10", of = parts): PaidAdvance => ({ id: "a", staffId: "dana", who: "Dana Example", fils, paidOn, parts: of }); // prettier-ignore
  const left = (a: PaidAdvance, goLive: string, started = false) => advancesOn([a], goLive, started).map((x) => x.left);

  it("are those paid out before the books' first day, with what is left on it", () => {
    expect(left(paid(1000_00), "2027-12-01")).toEqual([700_00]); // December's part comes off in the books
    expect(left(paid(1000_00), "2028-01-01")).toEqual([400_00]);
    expect(left(paid(1000_00), "2027-11-10")).toEqual([]); // paid out on the first day: an entry of its own
  });
  it("saved again once the books have started, less all that was taken back of it", () =>
    expect(left(paid(1000_00), "2027-12-01", true)).toEqual([400_00]));
  it("leave out one that is paid back", () => expect(left(paid(600_00), "2028-01-01")).toEqual([]));
});

describe("what the opening list holds of a month's salaries (DR-13)", () => {
  it("a row names its month, in full or short, or none", () => {
    expect(canHold("2027-12", "Salaries to pay, December")).toBe("named");
    expect(canHold("2027-12", "dec 2027")).toBe("named");
    expect(canHold("2027-12", "Salaries to pay, August")).toBe(false);
    expect(canHold("2027-12", "Salaries to pay")).toBe("unnamed");
    expect(canHold("2027-12", "Last salary of Marwan Example")).toBe("unnamed"); // no month in a name
    expect(canHold("2027-05", "May")).toBe("named");
  });
  it("comes off the rows that name it first, never off another month's, and as far as they go", () => {
    const typed = [
      { item: "any", what: "Salaries to pay", fils: -1000_00 },
      { item: "aug", what: "August", fils: -9000_00 },
      { item: "dec", what: "December", fils: -500_00 },
    ];
    expect(salariesOf("2027-12", 700_00, typed)).toEqual([{ item: "dec", fils: 500_00 }, { item: "any", fils: 200_00 }]); // prettier-ignore
    expect(salariesOf("2027-12", 2000_00, typed)).toEqual([{ item: "dec", fils: 500_00 }, { item: "any", fils: 1000_00 }]); // prettier-ignore
    expect(salariesOf("2027-11", 100_00, typed.slice(1))).toEqual([]);
  });
});

describe("what a row of the opening list says of itself", () => {
  it("nothing where its text is the kind's name, today's or the earlier one", () => {
    expect(ownText(null, "bills")).toBe("");
    expect(ownText("POS pending settlement", "card_waiting")).toBe("");
    expect(ownText("Card money on its way", "card_waiting")).toBe("");
    expect(ownText("Nomod money on its way", "nomod_waiting")).toBe("");
    expect(ownText("Cheque on its way", "cheque_waiting")).toBe("");
  });
  it("whatever somebody typed, however it ends", () =>
    expect(ownText("Printer on its way", "bills")).toBe("Printer on its way"));
});
