import { describe, expect, it } from "vitest";
import { bookEntryKind } from "@/lib/db/schema";
import { BY_RAIZ, detailsOf, entryLabel, mayReverse, putRight } from "../kinds";

describe("what Entries (A3) says of an entry", () => {
  const row = { what: "Printer toner", who: [], categories: [], from: [], into: [] };
  it.each([
    ["an expense", { kind: "expense", who: ["Example Office Supplies"], categories: ["Utilities - Printer"], from: ["Example Bank"] }, ["Printer toner", "Example Office Supplies", "Utilities - Printer", "from Example Bank"]],
    ["a fee, which is always fees", { kind: "fee", what: "RLC-0415", who: ["Huda Example"], categories: ["Fees"], into: ["Cash in hand"] }, ["RLC-0415", "Huda Example", "into Cash in hand"]],
    ["a transfer, whose name is its kind", { kind: "transfer", what: "Transfer", from: ["Cash in hand"], into: ["Example Bank"] }, ["from Cash in hand", "into Example Bank"]],
    ["a bill, which moves no money", { kind: "bill", what: "Exercise books", who: ["Example Stationers"], categories: ["Store"] }, ["Exercise books", "Example Stationers", "Store"]],
  ] as const)("%s", (_, entry, parts) => expect(detailsOf({ ...row, ...entry })).toEqual(parts)); // prettier-ignore

  it("has a name for every kind, and Reverse for exactly those made by hand", () => {
    for (const kind of bookEntryKind.enumValues) expect(entryLabel(kind)).toMatch(/^[A-Z]/);
    expect(bookEntryKind.enumValues.filter((k) => !mayReverse(k))).toEqual(["reversal", ...Object.keys(BY_RAIZ)]);
    expect(mayReverse("adjustment")).toBe(true);
    expect(mayReverse("settle")).toBe(true);
  });

  it("says where a payment is put right only while its receipt stands", () => {
    expect(putRight("fee", false)).toBe("Cancel in Fee collection");
    expect(putRight("fee", true)).toBe("");
    expect(putRight("opening", true)).toBe("Set in Setup & categories");
    expect(putRight("expense", false)).toBeUndefined();
  });
});
