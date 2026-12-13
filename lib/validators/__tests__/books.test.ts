import { describe, expect, it } from "vitest";
import { moneyAccountsInput, openingInput } from "../books";

const ID = "11111111-1111-4111-8111-111111111111";
const open = (over: object) => openingInput.safeParse({ institutionId: ID, goLive: "2027-09-01", ...over });
const row = (over: object = {}) => ({ kind: "bills", who: "Example Bus Company", amount: "3,150.00", ...over });

describe("openingInput (A10)", () => {
  it("reads typed dirhams as fils; an account left empty or at 0 has no balance", () => {
    const r = open({ balance: { [ID]: " 2,000.50 " }, row: { 4: row({ what: " August ", dueOn: "2027-09-05" }) } });
    expect(r.data?.balance).toEqual({ [ID]: 200050 });
    expect(r.data?.row).toEqual([
      { kind: "bills", who: "Example Bus Company", what: "August", amount: 315000, dueOn: "2027-09-05" },
    ]);
    for (const none of ["", "0", "0.00"]) expect(open({ balance: { [ID]: none } }).data?.balance).toEqual({ [ID]: 0 });
  });
  it.each([
    ["no date", { goLive: "" }],
    ["an amount that is not one", { balance: { [ID]: "2,0" } }],
    ["a negative amount", { balance: { [ID]: "-5" } }],
    ["a row of nothing", { row: { 0: row({ amount: "0" }) } }],
    ["a bill with nobody's name", { row: { 0: row({ who: " " }) } }],
    ["a kind that is not on the list", { row: { 0: row({ kind: "opening" }) } }],
  ])("refuses %s", (_, over) => expect(open(over).success).toBe(false));
  it("card money on its way names nobody", () => {
    expect(open({ row: { 0: { kind: "card_waiting", amount: "50" } } }).data?.row[0]).toMatchObject({ amount: 5000 });
  });
});

describe("moneyAccountsInput", () => {
  it("a new petty-cash box needs its name and who holds it", () => {
    const box = (over: object) => moneyAccountsInput.safeParse({ institutionId: ID, ...over }).success;
    expect(box({ newBox: "Petty cash" })).toBe(false);
    expect(box({ newBoxHolder: "Kavya Example" })).toBe(false);
    expect(box({ newBox: "Petty cash", newBoxHolder: "Kavya Example" })).toBe(true);
    expect(box({ newBox: "", newBoxHolder: "", newBank: "" })).toBe(true);
  });
});
