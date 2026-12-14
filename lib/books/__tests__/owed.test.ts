import { describe, expect, it } from "vitest";
import { bookRows, owedRows, type BookEntry, type Owed } from "../owed";

const TODAY = "2027-10-14";
const GO_LIVE = "2027-09-01";
const owed = (over: Partial<Owed>): Owed => ({ item: "i", key: "people_owe", partyId: "p", who: "Ahmed Example", kind: "staff", what: "Salary advance", reference: null, dueOn: null, openedOn: "2027-09-10", atStart: false, fils: 500_00, ...over }); // prettier-ignore

describe("what is owed (A6)", () => {
  it("is as old as the day it began, and from go-live when it was there before", () => {
    const rows = owedRows(
      [
        owed({}),
        owed({ key: "customers", what: "Hall hire", openedOn: "2027-10-10", fils: 840_00 }),
        owed({ key: "deposits_paid", what: "Ejari", openedOn: GO_LIVE, atStart: true, fils: 10_000_00 }),
        owed({ key: "deposits_held", what: "Deposit held", openedOn: "2027-10-06", fils: -2000_00 }),
      ],
      TODAY,
    );
    expect(rows.map((r) => [r.for, r.age, r.fils])).toEqual([
      ["Salary advance", "34 days", 500_00],
      ["Hall hire", "4 days", 840_00],
      ["Deposit paid: Ejari", "from go-live", 10_000_00],
      ["Deposit held", "8 days", 2000_00],
    ]);
  });
  it("is filtered by age: under 30 days, 30 to 60, over 60", () => {
    const days = ["2027-10-14", "2027-09-15", "2027-09-14", "2027-08-15", "2027-08-14"];
    const items = days.map((openedOn) => owed({ what: openedOn, openedOn }));
    const left = (age: Parameters<typeof owedRows>[2]) => owedRows(items, TODAY, age).map((r) => r.for);
    expect(left("under30")).toEqual(days.slice(0, 2));
    expect(left("30to60")).toEqual(days.slice(2, 4));
    expect(left("over60")).toEqual(days.slice(4));
  });
});

describe("a book (A7)", () => {
  // the wireframe's Cash in hand, from 7 October on
  const line = (date: string, kind: BookEntry["kind"], aed: number, what = ""): BookEntry => ({ id: `${date}${what}${aed}`, date, kind, late: false, details: [what], fils: aed * 100 }); // prettier-ignore
  const OCTOBER = [
    line("2027-10-07", "expense", -189, "Car fuel"),
    line("2027-10-12", "fee", 23_100),
    line("2027-10-12", "fee", 2100),
    line("2027-10-13", "fee", 2100),
    line("2027-10-13", "expense", -84, "Drinking water"),
    line("2027-10-13", "fee", 2100),
    line("2027-10-13", "transfer", -20_000, "into Example Bank"),
    line("2027-10-13", "fee", 1575),
    line("2027-10-14", "fee", 1260),
  ];
  it("has one row for a day's fee payments, and the balance after every row", () => {
    const { rows, closing } = bookRows(3951_00, OCTOBER, 1);
    expect(rows.map((r) => [r.date.slice(8), r.receipts ?? r.details.join(), r.fils / 100, r.balance / 100])).toEqual([
      ["07", "Car fuel", -189, 3762],
      ["12", 2, 25_200, 28_962],
      ["13", 3, 5775, 34_737],
      ["13", "Drinking water", -84, 34_653],
      ["13", "into Example Bank", -20_000, 14_653],
      ["14", "", 1260, 15_913],
    ]);
    expect(closing).toBe(15_913_00);
  });
  it("reads a supplier's bills and an income account as they grow", () => {
    const { rows, closing } = bookRows(-2310_00, [line("2027-10-08", "pay_bill", 2310), line("2027-10-09", "bill", -441)], -1); // prettier-ignore
    expect(rows.map((r) => [r.fils / 100, r.balance / 100])).toEqual([
      [-2310, 0],
      [441, 441],
    ]);
    expect(closing).toBe(441_00);
  });
});
