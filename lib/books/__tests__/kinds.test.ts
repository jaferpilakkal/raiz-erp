import { describe, expect, it } from "vitest";
import { bookEntryKind } from "@/lib/db/schema";
import { FORM_KINDS } from "../forms";
import { BY_RAIZ, detailsOf, entryLabel, mayReverse, movedOf, putRight } from "../kinds";

describe("what Entries (A3) says of an entry", () => {
  const row = { what: "Printer toner", who: [], categories: [], from: [], into: [] };
  it.each([
    ["an expense", { kind: "expense", who: ["Example Office Supplies"], categories: ["Utilities - Printer"], from: ["Example Bank"] }, ["Printer toner", "Example Office Supplies", "Utilities - Printer", "from Example Bank"]],
    ["a fee, which is always fees", { kind: "fee", what: "RLC-0415", who: ["Huda Example"], categories: ["Fees"], into: ["Cash in hand"] }, ["RLC-0415", "Huda Example", "into Cash in hand"]],
    ["a transfer, whose name is its kind", { kind: "transfer", what: "Transfer", from: ["Cash in hand"], into: ["Example Bank"] }, ["from Cash in hand", "into Example Bank"]],
    ["an expense a person paid", { kind: "expense", what: "Printer ink", categories: ["Office Items"], paidBy: "Sara Example" }, ["Printer ink", "Office Items", "paid by Sara Example"]],
    ["a bill, which moves no money", { kind: "bill", what: "Exercise books", who: ["Example Stationers"], categories: ["Store"] }, ["Exercise books", "Example Stationers", "Store"]],
  ] as const)("%s", (_, entry, parts) => expect(detailsOf({ ...row, ...entry })).toEqual(parts)); // prettier-ignore

  it("names every kind a form makes by what happened (remaining-portals §2.5)", () =>
    expect(FORM_KINDS.map(entryLabel).join(" · ")).toBe(
      "Income received · Income to collect · Owed income received · Expense · Bill · Bill payment · Person repaid · " +
        "Money back from supplier · Transfer · Money given to a person · Money back from a person · Deposit paid · " +
        "Deposit back · Deposit taken · Deposit returned · Paid for the other institution · VAT paid · " +
        "VAT refund received",
    ));

  it("has a name for every kind, and Reverse for exactly those made by hand", () => {
    for (const kind of bookEntryKind.enumValues) expect(entryLabel(kind)).toMatch(/^[A-Z]/);
    expect(entryLabel("person_paid")).toBe("Expense"); // entered before its form went
    expect(bookEntryKind.enumValues.filter((k) => !mayReverse(k))).toEqual(["reversal", ...Object.keys(BY_RAIZ)]);
    expect(mayReverse("adjustment")).toBe(true);
    expect(mayReverse("settle")).toBe(true);
  });

  it("names a way that exists to put right what Raiz posted (DR-33)", () => {
    expect(putRight("salary", false)).toBe("Put right by an arrear in HR");
    for (const kind of ["advance", "salary_paid", "refund"] as const)
      expect(putRight(kind, false)).toBe("Put right by an adjustment entry");
  });

  it("says where a payment is put right only while its receipt stands", () => {
    expect(putRight("fee", false)).toBe("Cancel in Fee collection");
    expect(putRight("fee", true)).toBe("");
    expect(putRight("reversal", false)).toBe(""); // for everyone: the page says "Super admin only" where there is no note
    expect(putRight("opening", true)).toBe("Set in Setup & categories");
    expect(putRight("expense", false)).toBeUndefined();
  });

  it("says which way the money went, by the money accounts it left and reached", () => {
    expect(movedOf([], ["Cash in hand"])).toBe("in");
    expect(movedOf(["Example Bank"], [])).toBe("out");
    expect(movedOf(["Cash in hand"], ["Example Bank"])).toBe("between");
    expect(movedOf([], [])).toBe("between"); // a bill not paid yet, a salary put down as owed
  });
});
