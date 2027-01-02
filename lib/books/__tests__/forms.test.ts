import { describe, expect, it } from "vitest";
import { entryDay, FORM_GROUPS, FORM_KINDS, FORMS, formLines, journal, markOf, moneyOf, namer, needsNote, openOf, personOf, sides, TO_CHECK, whatOf, whoOf, type Answers, type Choices, type FormKind } from "../forms"; // prettier-ignore

// M17 task 6: under each form, the two sides the wireframe (A2) shows, with its names and figures.
const choices: Choices = {
  names: {
    cash: "Cash in hand",
    to_check: "Unmatched",
    vat_reclaim: "VAT receivable",
    bills: "Bills payable",
    people_owe: "Advances to people",
    owe_people: "People to repay",
    other_owes: "Due from the other institution",
    owe_other: "Due to the other institution",
    deposits_paid: "Deposits paid",
    deposits_held: "Deposits held",
    customers: "Customers",
    vat_owed: "VAT payable",
    vat_difference: "VAT difference",
    others: "Others",
  },
  money: [
    { value: "cash", label: "Cash in hand" },
    { value: "bank", label: "Bank, Example Bank" },
    { value: "short", label: "Cash difference, 13 Oct", left: 84_00 },
    { value: "over", label: "Cash difference, 12 Oct", left: -20_00 },
  ],
  categories: [
    { value: "printer", label: "Utilities - Printer" },
    { value: "refreshments", label: "Refreshments" },
  ],
  income: [
    { value: "others", label: "Others" },
    { value: "fees", label: "Fees" },
    { value: "uniforms", label: "Uniforms" },
  ],
  people: [
    { value: "khalid", label: "Khalid Example (director)", name: "Khalid Example", kind: "director" },
    { value: "sara-login", label: "Sara Example (staff)", name: "Sara Example", kind: "staff" },
  ],
  known: [],
  open: [
    { item: "sep", key: "bills", partyId: "bus", who: "Example Bus Company", what: "September", dueOn: "2027-10-15", fils: -2310_00 }, // prettier-ignore
    { item: "oct", key: "bills", partyId: "bus", who: "Example Bus Company", what: "October", dueOn: "2027-11-15", fils: -2310_00 }, // prettier-ignore
    { item: "ink", key: "owe_people", partyId: "sara", who: "Sara Example", what: "Printer ink", dueOn: null, fils: -200_00 }, // prettier-ignore
    { item: "held", key: "deposits_held", partyId: "canteen", who: "Example Canteen Services", what: "Canteen contract", dueOn: null, fils: -2000_00 }, // prettier-ignore
    { item: "hall", key: "customers", partyId: "club", who: "Community Club Example", what: "Hall hire", dueOn: "2027-10-25", fils: 840_00 }, // prettier-ignore
    { item: "card", key: "people_owe", partyId: "khalid", who: "Khalid Example", what: "Personal purchase", dueOn: null, fils: 500_00, person: "khalid", given: true }, // prettier-ignore
    { item: "advance", key: "people_owe", partyId: "sara", who: "Sara Example", what: "Salary advance", dueOn: null, fils: 800_00, person: "sara-login" }, // prettier-ignore
    { item: "dewa", key: "deposits_paid", partyId: "dewa", who: "DEWA", what: "Connection", dueOn: null, fils: 2000_00 }, // prettier-ignore
    { item: "clean", key: "owe_other", partyId: "rg", who: "Raiz Global", what: "Cleaning items", dueOn: null, fils: -1050_00 }, // prettier-ignore
  ],
  other: { id: "rg-id", name: "Raiz Global", categories: [{ value: "their-cleaning", label: "Cleaning Items" }] },
  vat: {
    months: [
      { month: "2027-09", owed: 8910_00, reclaim: 621_00 },
      { month: "2027-10", owed: 50_00, reclaim: 100_00 },
    ],
    open: "2027-11",
  },
};
const shown = (kind: FormKind, a: Answers) => {
  const lines = formLines(kind, a, choices);
  if (!lines) return null;
  const { to, from } = sides(lines, choices, whoOf(kind, a, choices));
  return [to, from].map((side) => Object.fromEntries(side.map((r) => [r.name, r.fils / 100])));
};
const bill = { beforeVat: 1000_00, vat: 50_00, deduction: 0, extra: 0 };

describe("each form posts what the wireframe shows under it", () => {
  it.each<[FormKind, Answers, Record<string, number>, Record<string, number>]>([
    [
      "expense",
      { category: "printer", money: "bank", bill: { ...bill, deduction: 50_00, extra: 10_00 } },
      { "Utilities - Printer": 960, "VAT receivable": 50 },
      { "Bank, Example Bank": 1010 },
    ],
    ["pay_bill", { party: "bus", items: ["sep"], fils: 2310_00, money: "bank" }, { "Bills payable: Example Bus Company": 2310 }, { "Bank, Example Bank": 2310 }], // prettier-ignore
    ["transfer", { money: "cash", to: "bank", fils: 20000_00 }, { "Bank, Example Bank": 20000 }, { "Cash in hand": 20000 }], // prettier-ignore
    ["to_person", { person: "khalid", fils: 500_00, money: "bank" }, { "Owed by Khalid Example": 500 }, { "Bank, Example Bank": 500 }], // prettier-ignore
    ["repay_person", { party: "sara", fils: 200_00, money: "cash" }, { "Owed to Sara Example": 200 }, { "Cash in hand": 200 }], // prettier-ignore
    ["deposit_paid", { who: "Example Landlord", fils: 1500_00, money: "bank" }, { "Deposits paid: Example Landlord": 1500 }, { "Bank, Example Bank": 1500 }], // prettier-ignore
    ["deposit_return", { party: "canteen", fils: 2000_00, money: "bank" }, { "Deposits held: Example Canteen Services": 2000 }, { "Bank, Example Bank": 2000 }], // prettier-ignore
    ["paid_for_other", { category: "their-cleaning", money: "bank", bill }, { "Owed by Raiz Global": 1050 }, { "Bank, Example Bank": 1050 }], // prettier-ignore
    ["other_income", { category: "others", money: "bank", bill: { ...bill, beforeVat: 1200_00, vat: 60_00 } }, { "Bank, Example Bank": 1260 }, { Others: 1200, "VAT payable": 60 }], // prettier-ignore
    ["receive_owed", { party: "club", items: ["hall"], fils: 840_00, money: "bank" }, { "Bank, Example Bank": 840 }, { "Owed by Community Club Example": 840 }], // prettier-ignore
    ["from_person", { party: "khalid", fils: 500_00, money: "bank" }, { "Bank, Example Bank": 500 }, { "Owed by Khalid Example": 500 }], // prettier-ignore
    ["deposit_back", { party: "dewa", fils: 2000_00, money: "bank" }, { "Bank, Example Bank": 2000 }, { "Deposits paid: DEWA": 2000 }], // prettier-ignore
    ["deposit_taken", { who: "Example Canteen Services", fils: 2000_00, money: "bank" }, { "Bank, Example Bank": 2000 }, { "Deposits held: Example Canteen Services": 2000 }], // prettier-ignore
    ["bill", { who: "Example Stationers", category: "printer", bill: { ...bill, beforeVat: 420_00, vat: 21_00 } }, { "Utilities - Printer": 420, "VAT receivable": 21 }, { "Bills payable: Example Stationers": 441 }], // prettier-ignore
    ["income_later", { who: "Community Club Example", category: "others", bill: { ...bill, beforeVat: 800_00, vat: 40_00 } }, { "Owed by Community Club Example": 840 }, { Others: 800, "VAT payable": 40 }], // prettier-ignore
    ["expense", { money: "khalid", category: "printer", bill: { ...bill, beforeVat: 300_00, vat: 15_00 } }, { "Utilities - Printer": 300, "VAT receivable": 15 }, { "Owed by Khalid Example": 315 }], // prettier-ignore
    ["from_supplier", { who: "Example Office Supplies", category: "printer", money: "bank", bill: { ...bill, beforeVat: 200_00, vat: 10_00 } }, { "Bank, Example Bank": 210 }, { "Utilities - Printer": 200, "VAT receivable": 10 }], // prettier-ignore
    ["vat_paid", { months: ["2027-09"], fils: 8300_00, money: "bank" }, { "VAT payable": 8910, "VAT difference": 11 }, { "VAT receivable": 621, "Bank, Example Bank": 8300 }], // prettier-ignore
    ["vat_refunded", { months: ["2027-10"], fils: 52_00, money: "bank" }, { "Bank, Example Bank": 52, "VAT payable": 50 }, { "VAT difference": 2, "VAT receivable": 100 }], // prettier-ignore
  ])("%s", (kind, answers, to, from) => expect(shown(kind, answers)).toEqual([to, from]));

  it("is in the menu under the drawing's groups and names, its entries under what happened", () => {
    const menu = FORM_GROUPS.map(([group, title]) => [
      title,
      ...FORM_KINDS.filter((k) => FORMS[k].group === group).map((k) => `${FORMS[k].label} → ${FORMS[k].entry}`),
    ]);
    expect(menu).toEqual([
      [
        "Income",
        "Receive income → Income received",
        "Record income to collect later → Income to collect",
        "Receive income owed → Owed income received",
      ],
      [
        "Expenses",
        "Record an expense → Expense",
        "Record a bill to pay later → Bill",
        "Pay a bill → Bill payment",
        "Repay a person → Person repaid",
        "Get money back from a supplier → Money back from supplier",
      ],
      [
        "Other transactions",
        "Transfer between accounts → Transfer",
        "Give money to a person → Money given to a person",
        "Get money back from a person → Money back from a person",
        "Pay a deposit → Deposit paid",
        "Get a deposit back → Deposit back",
        "Take a deposit → Deposit taken",
        "Return a deposit → Deposit returned",
        "Pay for the other institution → Paid for the other institution",
      ],
      ["VAT", "Pay VAT to the government → VAT paid", "Receive a VAT refund → VAT refund received"],
    ]);
  });
});

describe("an expense a person paid", () => {
  const paid = (money: string, aed: number) =>
    shown("expense", { money, category: "printer", bill: { ...bill, beforeVat: aed * 100, vat: 0 } })?.[1];

  it("comes off what they hold of the school's money first, and the rest is owed to them", () => {
    expect(paid("khalid", 500)).toEqual({ "Owed by Khalid Example": 500 });
    expect(paid("khalid", 620)).toEqual({ "Owed by Khalid Example": 500, "Owed to Khalid Example": 120 });
  });

  it("never comes off a salary advance or a debt from the opening list", () => {
    expect(choices.open.some((o) => o.key === "people_owe" && o.person === "sara-login")).toBe(true);
    expect(paid("sara-login", 200)).toEqual({ "Owed to Sara Example": 200 });
  });
});

describe("money back from a supplier", () => {
  const back = (over: Answers) => formLines("from_supplier", { who: "Example Bus Company", category: "printer", bill: { ...bill, beforeVat: 200_00, vat: 10_00 }, ...over }, choices); // prettier-ignore

  it("goes off an open bill of that supplier, never more than the bill has left", () => {
    expect(back({ money: "sep" })).toContainEqual({ at: { item: "sep" }, fils: 210_00 });
    expect(back({ money: "sep", bill: { ...bill, beforeVat: 2300_00, vat: 10_01 } })).toBeNull();
    expect(back({ money: "sep", who: "Example Office Supplies" })).toBeNull();
  });

  it("offers the accounts money arrives in, and that supplier's bills", () => {
    const offered = (who: string) => moneyOf("from_supplier", { who }, choices).map((o) => o.label);
    expect(offered("example bus company")).toEqual([
      "Cash in hand",
      "Bank, Example Bank",
      "Cash difference, 12 Oct",
      "Off an open bill: September",
      "Off an open bill: October",
    ]);
    expect(offered("")).toHaveLength(3);
  });
});

describe("the two dates", () => {
  it("income and expenses ask both, what is not paid yet only its own, everything else only the payment date", () => {
    const dates = (kind: FormKind) =>
      FORMS[kind].fields.flatMap((f) => (["date", "invoiceDate"].includes(f.ask) ? [f.label] : []));
    expect(dates("expense")).toEqual(["Payment date", "Bill date"]);
    expect(dates("paid_for_other")).toEqual(["Payment date", "Bill date"]);
    expect(dates("other_income")).toEqual(["Payment date", "Invoice date"]);
    expect(dates("from_supplier")).toEqual(["Payment date", "Credit note date"]);
    expect([dates("bill"), dates("income_later")]).toEqual([["Bill date"], ["Invoice date"]]);
    for (const kind of ["receive_owed", "pay_bill", "repay_person", "transfer", "to_person", "vat_paid"] as const)
      expect(dates(kind)).toEqual(["Payment date"]);
  });
  it("a bill of a closed month, or from before the books, counts on the first open day; money stays on its day", () => {
    const on = (kind: FormKind, date: string) => entryDay({ kind, date }, "2027-01", "2026-09-01");
    expect(on("bill", "2026-12-20")).toBe("2027-01-01");
    expect(on("income_later", "2026-12-20")).toBe("2027-01-01");
    expect(on("bill", "2027-01-09")).toBe("2027-01-09");
    expect(entryDay({ kind: "bill", date: "2026-08-30" }, "2026-09", "2026-09-14")).toBe("2026-09-14");
    expect(on("expense", "2026-12-20")).toBe("2026-12-20"); // the database refuses it
  });
});

describe("what a form refuses or takes besides", () => {
  it("pays all of one bill and part of the next, oldest first, and never more than is ticked", () => {
    const both = { party: "bus", items: ["sep", "oct"], money: "bank" };
    expect(formLines("pay_bill", { ...both, fils: 3000_00 }, choices)).toEqual([
      { at: { item: "sep" }, fils: 2310_00 },
      { at: { item: "oct" }, fils: 690_00 },
      { at: { account: "bank" }, fils: -3000_00 },
    ]);
    expect(formLines("pay_bill", { ...both, items: ["oct"], fils: 2310_01 }, choices)).toBeNull();
    expect(formLines("pay_bill", { ...both, items: [], fils: 1_00 }, choices)).toBeNull();
  });

  it("pays salaries nobody in HR has a month for as they stand, with nobody by name (DR-13)", () => {
    const august = { item: "august", key: "salaries_to_pay" as const, partyId: null, who: null, what: "Salaries, August", dueOn: null, fils: -58_000_00 }; // prettier-ignore
    const a = { party: "august", items: ["august"], fils: 58_000_00, money: "bank" };
    expect(formLines("pay_bill", a, { ...choices, open: [...choices.open, august] })).toBeNull(); // it is paid from Owed & advances
    const c = { ...choices, open: [...choices.open, { ...august, alone: true as const }] };
    expect(formLines("pay_bill", a, c)).toEqual([
      { at: { item: "august" }, fils: 58_000_00 },
      { at: { account: "bank" }, fils: -58_000_00 },
    ]);
    expect([whatOf("pay_bill", a, c), whoOf("pay_bill", a, c)]).toEqual(["Salaries, August", undefined]);
    expect(formLines("repay_person", a, c)).toBeNull();
  });

  it("refuses to repay a person more than the school owes them", () =>
    expect(formLines("repay_person", { party: "sara", fils: 200_01, money: "cash" }, choices)).toBeNull());

  it("takes a purchase found after the close from that day's cash difference", () =>
    expect(
      shown("expense", { category: "refreshments", money: "short", bill: { ...bill, beforeVat: 84_00, vat: 0 } }),
    ).toEqual([{ Refreshments: 84 }, { "Cash difference, 13 Oct": 84 }]));

  it("takes from a shortage and gives to a surplus, never the other way round", () => {
    const a = { money: "short", to: "bank", fils: 10_00 };
    expect(formLines("transfer", a, choices)).not.toBeNull();
    expect(formLines("transfer", { ...a, money: "over" }, choices)).toBeNull();
    expect(formLines("transfer", { ...a, money: "bank", to: "short" }, choices)).toBeNull();
    expect(shown("transfer", { ...a, money: "cash", to: "over" })![0]).toEqual({ "Cash difference, 12 Oct": 10 });
  });

  it("settles what the school owes the other institution by a transfer to it, never more", () => {
    const to = { money: "bank", to: "rg-id" };
    expect(shown("transfer", { ...to, fils: 1050_00 })).toEqual([{ "Owed to Raiz Global": 1050 }, { "Bank, Example Bank": 1050 }]); // prettier-ignore
    expect(formLines("transfer", { ...to, fils: 1050_01 }, choices)).toBeNull();
  });

  it("moves money to To check with its note, and never to the account it came from", () => {
    const a = { money: "bank", to: TO_CHECK, fils: 90_00, note: "Chargeback, receipt RLC-0388" };
    expect(formLines("transfer", a, choices)![0]).toEqual({
      at: { opens: { key: "to_check", what: a.note, partyId: undefined, note: a.note } },
      fils: 90_00,
    });
    expect(formLines("transfer", { ...a, to: "bank" }, choices)).toBeNull();
  });

  it("puts money received against a surplus, never against a shortage", () => {
    const a = { category: "fees", money: "over", bill: { ...bill, beforeVat: 20_00, vat: 0 } };
    expect(shown("other_income", a)).toEqual([{ "Cash difference, 12 Oct": 20 }, { Fees: 20 }]);
    expect(formLines("other_income", { ...a, money: "short" }, choices)).toBeNull();
  });

  it("wants a note for income under Others and for what goes to To check", () => {
    expect(needsNote("other_income", { category: "others" }, choices)).toBe(true);
    expect(needsNote("income_later", { category: "others" }, choices)).toBe(true);
    expect(needsNote("other_income", { category: "fees" }, choices)).toBe(false);
    expect(needsNote("income_later", { category: "uniforms" }, choices)).toBe(false);
    expect(needsNote("transfer", { to: TO_CHECK }, choices)).toBe(true);
    expect(needsNote("transfer", { to: "bank" }, choices)).toBe(false);
  });

  it("gives no lines while an answer is missing or is not among the choices", () => {
    for (const kind of FORM_KINDS) expect(formLines(kind, {}, choices)).toBeNull();
    expect(formLines("expense", { category: "their-cleaning", money: "bank", bill }, choices)).toBeNull();
    expect(formLines("expense", { category: "printer", money: "elsewhere", bill }, choices)).toBeNull();
  });

  it("is about what it pays off when nothing is typed", () => {
    expect(whatOf("pay_bill", { party: "bus", items: ["sep", "oct"] }, choices)).toBe("September, October");
    expect(whatOf("transfer", { note: "Cash taken to the bank" }, choices)).toBe("Cash taken to the bank");
    expect(whatOf("transfer", {}, choices)).toBe("Transfer");
    expect(whatOf("pay_bill", {}, choices)).toBe("Bill payment"); // never the form's verb
    expect(whatOf("vat_paid", { months: ["2027-10", "2027-09"] }, choices)).toBe("Sep 2027, Oct 2027");
  });

  it("settles VAT for at least one month, and only for months still offered", () => {
    const settle = (...months: string[]) => formLines("vat_paid", { months, fils: 100, money: "bank" }, choices);
    expect(settle("2027-09", "2027-10")).not.toBeNull();
    expect([settle(), settle("2027-11"), settle("2027-09", "2027-08")]).toEqual([null, null, null]);
  });

  it("takes a deposit from somebody on the list by the label that picks them, else from an outsider", () => {
    const from = (who: string) => personOf("deposit_taken", { who }, choices)?.value;
    expect([from("Sara Example (staff)"), from("Sara Example")]).toEqual(["sara-login", undefined]);
  });

  it("offers no open item before the party is chosen", () => {
    for (const kind of FORM_KINDS) if (FORMS[kind].pays) expect(openOf(kind, {}, choices)).toEqual([]);
  });
});

describe("Add as it is drawn", () => {
  it("marks each form by what happens to the money", () => {
    const marks = (["transfer", "to_person", "from_person", "expense", "bill", "other_income"] as const).map(markOf);
    expect(marks).toEqual(["between", "between", "between", "out", "later", "in"]);
  });

  it("shows what it will save as a journal entry whose debit is its credit", () => {
    const a = { category: "printer", money: "bank", bill };
    const rows = journal(formLines("expense", a, choices)!, namer(choices));
    expect(rows).toEqual([
      { account: "Utilities - Printer", debit: 1000_00, credit: null },
      { account: "VAT receivable", debit: 50_00, credit: null },
      { account: "Bank, Example Bank", debit: null, credit: 1050_00 },
    ]);
  });

  it("explains nothing under a form", () => {
    for (const form of Object.values(FORMS)) expect(Object.keys(form)).not.toEqual(expect.arrayContaining(["hint"]));
    for (const form of Object.values(FORMS)) expect("note" in form).toBe(false);
  });
});
