import { describe, expect, it } from "vitest";
import {
  adjustmentInput,
  closeDayInput,
  entryInput,
  parseEntryFilters,
  parseReportQuery,
  moneyAccountsInput,
  openingInput,
} from "../books";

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
    expect(box({ newBoxHolder: ID })).toBe(false);
    expect(box({ newBox: "Petty cash", newBoxHolder: ID })).toBe(true);
    expect(box({ newBox: "Petty cash", newBoxHolder: "Kavya Example" })).toBe(false); // picked, not typed
    expect(box({ newBox: "", newBoxHolder: "", newBank: "" })).toBe(true);
  });
});

describe("an Add form", () => {
  const UUID = "33333333-3333-4333-8333-333333333333";
  const expense = {
    institutionId: UUID,
    form: "expense",
    date: "2027-10-14",
    category: UUID,
    what: "Printer toner",
    money: UUID,
    beforeVat: "1,000.00",
    vat: "50.00",
  };
  const refusals = (over: Record<string, unknown>) => {
    const r = entryInput.safeParse({ ...expense, ...over });
    return r.success ? [] : r.error.issues.map((i) => i.message);
  };

  it("takes a bill's figures as fils, with nothing for what is left empty", () =>
    expect(entryInput.parse(expense)).toMatchObject({
      kind: "expense",
      bill: { beforeVat: 1000_00, vat: 50_00, deduction: 0, extra: 0 },
      deductionReason: undefined,
      photo: [],
    }));

  it("names what is missing", () => {
    expect(refusals({ category: "", beforeVat: "" })).toEqual(["Fill in: Category.", "Fill in: Amount before VAT."]);
    expect(refusals({ form: "pay_bill", party: "", amount: "" })).toEqual(["Fill in: Supplier.", "Fill in: Amount."]);
    expect(refusals({ purchasedFrom: "", note: "" })).toEqual([]);
  });

  it("wants a reason with a deduction and extra charges, and the amount with a reason", () => {
    expect(refusals({ deduction: "50" })).toEqual(["Give the deduction its amount and its reason."]);
    expect(refusals({ extraReason: "Delivery" })).toEqual(["Give the extra charges their amount and their reason."]);
    expect(refusals({ deduction: "1,000", deductionReason: "All of it" })).toEqual([
      "The deduction takes the whole bill away.",
    ]);
  });

  it("the bill date is the payment date until another is given; a bill has only its own", () => {
    const dates = (over: object) => {
      const { date, invoiceDate } = entryInput.parse({ ...expense, ...over });
      return [date, invoiceDate];
    };
    expect(dates({})).toEqual(["2027-10-14", "2027-10-14"]);
    expect(dates({ invoiceDate: "2027-10-09" })).toEqual(["2027-10-14", "2027-10-09"]);
    expect(dates({ form: "bill", who: "Example Stationers", date: "", invoiceDate: "2027-10-09" })).toEqual(["2027-10-09", "2027-10-09"]); // prettier-ignore
    expect(dates({ form: "deposit_paid", who: "Example Landlord", amount: "5", invoiceDate: "2027-10-09" })).toEqual(["2027-10-14", undefined]); // prettier-ignore
    expect(refusals({ date: "" })).toContain("Fill in: Payment date.");
    expect(refusals({ form: "bill", who: "Example Stationers", date: "" })).toEqual(["Fill in: Bill date."]);
  });

  it("drops what its form does not ask", () => {
    const d = entryInput.parse({ ...expense, form: "deposit_paid", who: "Example Landlord", amount: "1,500", deduction: "9" }); // prettier-ignore
    expect(d).toMatchObject({ who: "Example Landlord", fils: 1500_00, bill: undefined, category: undefined });
  });
});

describe("an adjustment entry", () => {
  const row = (to: string, from: string) => ({ place: ID, to, from });
  const refusals = (rows: object[], over: object = {}) => {
    const r = adjustmentInput.safeParse({
      institutionId: ID,
      date: "2027-10-14",
      note: "September's office items were a table",
      row: Object.fromEntries(rows.map((x, i) => [i, x])),
      ...over,
    });
    return r.success ? r.data.row.map((x) => x.fils) : r.error.issues.map((x) => x.message);
  };
  it("signs where it went as plus and where it came from as minus", () =>
    expect(refusals([row("860.00", ""), row("", "500"), row("", "360.00")])).toEqual([860_00, -500_00, -360_00]));
  it.each([
    ["sides that differ by 1 fils", [row("860", ""), row("", "859.99")], {}, "Both sides have to be equal."],
    ["one account", [row("860", "")], {}, "Choose two or more accounts."],
    ["a row with both sides", [row("1", "1"), row("", "1")], {}, "Give each row an amount on one side."],
    ["a row with neither", [row("", ""), row("", "1")], {}, "Give each row an amount on one side."],
    ["no note", [row("1", ""), row("", "1")], { note: " " }, "Say in the note why this is needed."],
  ])("refuses %s", (_, rows, over, message) => expect(refusals(rows, over)).toContain(message));
});

describe("the filters of Entries (A3)", () => {
  const read = (q: Record<string, string>) => parseEntryFilters(q, "2027-10-14");
  it("is this month unless another or all of them are asked for", () => {
    expect(read({})).toEqual({ month: "2027-10" });
    expect(read({ month: "2027-09", category: ID, who: " Sara Example " })).toEqual({
      month: "2027-09",
      category: ID,
      who: "Sara Example",
    });
    expect(read({ month: "all" }).month).toBeNull();
  });
  it("drops what it does not know", () =>
    expect(read({ month: "2027-13", category: "", account: "x'--", who: "" })).toEqual({ month: "2027-10" }));
});

describe("closing a day (A4)", () => {
  const read = (over: object) => closeDayInput.safeParse({ institutionId: ID, day: "2027-10-13", ...over });
  const box = (counted: string) => ({ box: { [ID]: { shown: "1465300", counted, reason: " " } } });
  it("reads a count of nothing as nothing, and a blank as not counted", () => {
    expect(read(box("0")).data?.box[ID]).toEqual({ shown: 1465300, counted: 0, reason: undefined });
    expect(read(box("")).error?.issues[0].message).toBe("Count the cash first.");
    expect(read(box("12.345")).error?.issues[0].message).toBe("Type what was counted in dirhams, like 1,000.00.");
  });
  it("leaves out what a collector did not hand over yet, and refuses a mode with nothing to count", () => {
    expect(read({ handed: { [ID]: { cash: "4,200", pos: "" } } }).data?.handed[ID]).toEqual({ cash: 4200_00 });
    expect(read({ handed: { [ID]: { nomod: "1" } } }).success).toBe(false);
  });
});

describe("the months of a VAT return", () => {
  const read = (month: Record<string, string>, form = "vat_paid") =>
    entryInput.safeParse({ institutionId: ID, form, date: "2027-10-14", amount: "1", money: ID, to: ID, month });
  it("are the ticked ones, at least one; another form has none", () => {
    expect(read({ "2027-08": "on", "2027-09": "on" }).data?.months).toEqual(["2027-08", "2027-09"]);
    expect(read({}).success).toBe(false);
    expect(read({ "2027-13": "on" }).success).toBe(false);
    expect(read({ "2027-09": "yes" }).success).toBe(false);
    expect(read({ "2027-09": "on" }, "transfer").data?.months).toEqual([]);
  });
});

describe("the days of a report (A9)", () => {
  const read = (q: Record<string, string>, goLive = "2026-06-01", yearMonth = 4) =>
    parseReportQuery(q, "2027-10-14", [{ goLive, yearMonth }]);
  it("are this year so far unless others are asked for", () => {
    const usual = { basis: "payment", withoutVat: false, tick: undefined }; // the client's default, and every expense
    expect(read({})).toEqual({ report: "profit-and-loss", from: "2027-04-01", to: "2027-10-14", on: "2027-10-14", ...usual }); // prettier-ignore
    expect(read({ report: "vat-summary", to: "2027-03-31" })).toMatchObject({ report: "vat-summary", from: "2026-06-01", to: "2027-03-31" }); // prettier-ignore
  });
  it("are the financial year of Setup, the earlier one where two institutions differ", () => {
    expect(read({}, "2026-06-01", 9).from).toBe("2027-09-01");
    const both = [{ goLive: "2027-10-01", yearMonth: 1 }, { goLive: "2026-06-01", yearMonth: 9 }]; // prettier-ignore
    expect(parseReportQuery({}, "2027-10-14", both).from).toBe("2027-01-01");
  });
  it("never begin before the books, end after today or run backwards; nonsense is dropped", () => {
    expect(read({ from: "2000-01-01", on: "2000-01-01" }, "2027-09-01")).toMatchObject({ from: "2027-09-01", on: "2027-09-01" }); // prettier-ignore
    expect(read({ to: "2099-01-01", on: "x", report: "x" })).toMatchObject({ to: "2027-10-14", on: "2027-10-14", report: "profit-and-loss" }); // prettier-ignore
    expect(read({ from: "2027-10-10", to: "2027-09-10" })).toMatchObject({ from: "2027-09-10", to: "2027-09-10" });
  });
  it("read the basis, the VAT in the figures and the tick on the expense; anything else is the default", () => {
    expect(read({ basis: "invoice" }).basis).toBe("invoice");
    expect(read({ basis: "x" }).basis).toBe("payment");
    expect(read({ vat: "without", tick: "no" })).toMatchObject({ withoutVat: true, tick: "no" });
    expect(read({ vat: "x", tick: "x" })).toMatchObject({ withoutVat: false, tick: undefined });
    expect(parseEntryFilters({ tick: "with" }, "2027-10-14").tick).toBe("with");
  });
});
