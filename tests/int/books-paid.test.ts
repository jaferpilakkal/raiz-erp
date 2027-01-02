import "./setup";
import { and, desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FormKind } from "@/lib/books/forms";
import { cashDifference, entry, move, type Line } from "@/lib/books/rules";
import type { Basis, Tick } from "@/lib/books/reports";
import { formChoices } from "@/lib/db/books/add";
import { resultSums } from "@/lib/db/books/reports";
import { unsettledVat } from "@/lib/db/books/vat";
import { db } from "@/lib/db/client";
import { bookAccount, bookEntry, bookItem, bookParty } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { entryInput } from "@/lib/validators/books";
import { addEntry } from "@/lib/workflows/books/entries";
import { payOutAdvance, paySalaries, postSalaryMonth } from "@/lib/workflows/books/people";
import { postEntry } from "@/lib/workflows/books/post";
import { reverseEntry } from "@/lib/workflows/books/reverse";
import { cleanBooks, closeMonthOf, SUPER, testBooks, type TestBooks } from "./books";

// Income and expenses on the day they are paid, a part payment in proportion and to the fils (design README §3).
const GO_LIVE = "2026-12-01";
const jan = (d: number) => `2027-01-${String(d).padStart(2, "0")}`;
const feb = (d: number) => `2027-02-${String(d).padStart(2, "0")}`;
let a: TestBooks;
let bank: string;
let director: string;
const category: Record<string, string> = {};

const add = async (form: FormKind, date: string, fields: object) => {
  const r = await addEntry(SUPER, entryInput.parse({ institutionId: a.id, form, date, ...fields }), feb(28));
  expect(r).toEqual({ ok: true });
  return lastEntry();
};
const lastEntry = async () => {
  const [last] = await db().select({ id: bookEntry.id }).from(bookEntry).where(eq(bookEntry.institutionId, a.id)).orderBy(desc(bookEntry.createdAt)).limit(1); // prettier-ignore
  return last!.id;
};
const reverse = async (entryId: string, on: string) =>
  expect(await reverseEntry(SUPER, { institutionId: a.id, entryId, reason: "Example" }, on, true)).toEqual({
    ok: true,
  });
/** What one day counts: each category's income (minus) and expenses (plus) in fils, without its VAT and the VAT. */
const counts = async (
  from: string,
  { to = from, basis = "payment", tick }: { to?: string; basis?: Basis; tick?: Tick } = {},
) => {
  // prettier-ignore
  const sums = await resultSums(db(), [{ id: a.id, name: "Example" }], { from, to, basis, tick });
  return Object.fromEntries(sums.filter((s) => s.fils || s.vat).map((s) => [s.name, [s.fils, s.vat]]));
};
const open = async (what: string) => (await formChoices(db(), a.id)).open.find((o) => o.what === what)!;
/** Pays so much off one open item. */
const pay = async (form: "pay_bill" | "repay_person" | "receive_owed", date: string, what: string, amount: string) => {
  const o = await open(what);
  return add(form, date, { party: o.partyId ?? o.item, amount, money: bank, item: { [o.item]: "on" } });
};
const post = (kind: "opening" | "adjustment", entryDate: string, what: string, lines: Line[]) =>
  withActor(SUPER, "test", (tx) =>
    postEntry(tx, { institutionId: a.id, kind, entryDate, what, note: "Example", createdBy: SUPER }, lines),
  );

beforeAll(async () => {
  a = await testBooks("PAY", GO_LIVE);
  for (const c of (await formChoices(db(), a.id)).categories) category[c.label] = c.value;
  await withActor(SUPER, "test", async (tx) => {
    [{ id: bank }] = await tx
      .insert(bookAccount)
      .values({ institutionId: a.id, type: "bank", name: "Example Bank" })
      .returning({ id: bookAccount.id });
    [{ id: director }] = await tx
      .insert(bookParty)
      .values({ institutionId: a.id, kind: "director", name: "Khalid Example" })
      .returning({ id: bookParty.id });
  });
}, 60_000);
afterAll(() => cleanBooks([a.id]));

describe("a bill of 1,050.00 paid in two parts", () => {
  const first = { "Office Items": [33333, 1667] };
  const second = { "Office Items": [66667, 3333] };

  it("counts nothing on its own day, and a third of its cost and its VAT with a third of the money", async () => {
    const bill = { who: "Example Stationers", category: category["Office Items"], beforeVat: "1000", vat: "50" };
    await add("bill", "", { ...bill, invoiceDate: jan(9), what: "Chairs" });
    await pay("pay_bill", jan(13), "Chairs", "350");
    expect(await counts(jan(9))).toEqual({});
    expect(await counts(jan(13))).toEqual(first);
  });

  it("the rest with the rest, and a printed day never changes after it", async () => {
    const payment = await pay("pay_bill", jan(20), "Chairs", "700");
    expect([await counts(jan(13)), await counts(jan(20))]).toEqual([first, second]);
    await reverse(payment, jan(21));
    expect(await counts(jan(21))).toEqual({ "Office Items": [-66667, -3333] });
    await pay("pay_bill", jan(22), "Chairs", "700");
    expect([await counts(jan(13)), await counts(jan(20)), await counts(jan(22))]).toEqual([first, second, second]);
  });

  it("by invoice date all of it is on the day of the bill, and none where it is paid", async () => {
    expect(await counts(jan(9), { basis: "invoice" })).toEqual({ "Office Items": [100000, 5000] });
    expect(await counts(jan(10), { to: jan(31), basis: "invoice" })).toEqual({});
  });

  it("keeps its VAT tick on the day it is paid", async () => {
    expect(await counts(jan(13), { tick: "with" })).toEqual(first);
    expect(await counts(jan(13), { tick: "no" })).toEqual({});
  });
});

describe("what waits for its money", () => {
  it("an expense a person paid partly from the school's money: that part now, the rest when they are repaid", async () => {
    await add("to_person", feb(1), { person: director, what: "Company card", amount: "200", money: bank });
    await add("expense", feb(2), {
      money: director,
      category: category["Office Items"],
      what: "Ink",
      beforeVat: "250",
    });
    expect(await counts(feb(1))).toEqual({});
    expect(await counts(feb(2))).toEqual({ "Office Items": [20000, 0] });
    await pay("repay_person", feb(3), "Ink", "50");
    expect(await counts(feb(3))).toEqual({ "Office Items": [5000, 0] });
  });

  it("one payment of two bills counts each in its own category, with its own VAT", async () => {
    const who = "Example Services";
    await add("bill", "", { who, invoiceDate: feb(4), category: category["Cleaning Items"], what: "Mops", beforeVat: "100", vat: "5" }); // prettier-ignore
    await add("bill", "", { who, invoiceDate: feb(4), category: category["Refreshments"], what: "Water", beforeVat: "40", vat: "2" }); // prettier-ignore
    const [mops, water] = [await open("Mops"), await open("Water")];
    await add("pay_bill", feb(5), { party: mops.partyId, amount: "147", money: bank, item: { [mops.item]: "on", [water.item]: "on" } }); // prettier-ignore
    expect(await counts(feb(4))).toEqual({});
    expect(await counts(feb(5))).toEqual({ "Cleaning Items": [10000, 500], Refreshments: [4000, 200] });
  });

  it("a credit note off a bill not paid yet counts nothing; then only the rest is paid", async () => {
    const bill = { who: "Example Returns", category: category["Office Items"] };
    await add("bill", "", { ...bill, invoiceDate: feb(6), what: "Lamps", beforeVat: "200", vat: "10" });
    await add("from_supplier", feb(7), { ...bill, what: "One lamp back", beforeVat: "100", vat: "5", money: (await open("Lamps")).item }); // prettier-ignore
    expect(await counts(feb(7))).toEqual({});
    await pay("pay_bill", feb(8), "Lamps", "105");
    expect(await counts(feb(8))).toEqual({ "Office Items": [10000, 500] });
  });

  it("a bill reversed before it is paid counts on neither day", async () => {
    const id = await add("bill", "", { who: "Example Error", invoiceDate: feb(9), category: category["Office Items"], what: "Typed twice", beforeVat: "70" }); // prettier-ignore
    await reverse(id, feb(10));
    expect(await counts(feb(9), { to: feb(10) })).toEqual({});
  });

  it("income to collect counts on the day it comes", async () => {
    await add("income_later", "", { who: "Example Club", invoiceDate: feb(11), category: a.account.others, note: "Hall", beforeVat: "800", vat: "40" }); // prettier-ignore
    expect(await counts(feb(11))).toEqual({});
    await pay("receive_owed", feb(12), "Hall", "420");
    expect(await counts(feb(12))).toEqual({ Others: [-40000, -2000] });
  });

  it("a month's salaries count whole on the day they are paid, an advance taken back included", async () => {
    await withActor(SUPER, "test", async (tx) => {
      const by = { institutionId: a.id, createdBy: SUPER };
      const from = { account: bank };
      const advance = await payOutAdvance(tx, { ...by, partyId: director, fils: 800_00, from, date: feb(13) });
      const recovered = [{ item: advance!, fils: 800_00 }];
      const item = await postSalaryMonth(tx, { ...by, month: "2027-02", what: "February", gross: 10_000_00, recovered }, feb(14)); // prettier-ignore
      await paySalaries(tx, { ...by, owed: entry([{ item: item! }, 9_200_00]), what: "February", date: feb(15), from: entry([from, 9_200_00]) }); // prettier-ignore
    });
    expect(await counts(feb(13), { to: feb(14) })).toEqual({});
    expect(await counts(feb(15))).toEqual({ Salary: [10_000_00, 0] });
    expect(await counts(feb(14), { basis: "invoice" })).toEqual({ Salary: [10_000_00, 0] });
  });
});

describe("what the books opened with", () => {
  beforeAll(async () => {
    const opens = (key: "bills" | "customers" | "salaries_to_pay", what: string, fils: number): Line => ({ at: { opens: { key, what } }, fils }); // prettier-ignore
    await post("opening", GO_LIVE, "Opening balances", [
      opens("bills", "Old bill", -300_00),
      opens("customers", "Old invoice", 200_00),
      opens("salaries_to_pay", "November", -500_00),
      { at: { key: "vat_reclaim" }, fils: 5_00 },
      { at: { key: "opening" }, fils: 595_00 },
    ]);
  });
  const settle = async (what: string, on: string, kind: "pay_bill" | "receive_owed" | "salary_paid", fils: number) => {
    const [{ id }] = await db().select({ id: bookItem.id }).from(bookItem).where(and(eq(bookItem.institutionId, a.id), eq(bookItem.what, what))); // prettier-ignore
    await withActor(
      SUPER,
      "test",
      (tx) =>
      postEntry(tx, { institutionId: a.id, kind, entryDate: on, what, createdBy: SUPER }, move({ account: bank }, { item: id }, fils)), // prettier-ignore
    );
  };

  it("counts nothing by itself", async () => {
    expect(await counts(GO_LIVE)).toEqual({});
  });

  it("its bills and invoices count as Opening payables and receivables when they are paid, its salaries as Salary", async () => {
    await settle("Old bill", feb(16), "pay_bill", 300_00);
    await settle("Old invoice", feb(17), "receive_owed", -200_00);
    await settle("November", feb(18), "salary_paid", 500_00);
    expect(await counts(feb(16))).toEqual({ "Opening payables": [300_00, 0] });
    expect(await counts(feb(17))).toEqual({ "Opening receivables": [-200_00, 0] });
    expect(await counts(feb(18))).toEqual({ Salary: [500_00, 0] });
    expect(await counts(feb(16), { to: feb(18), basis: "invoice" })).toEqual({});
  });

  it("salaries the opening list did not hold count as Salary too", async () => {
    await withActor(
      SUPER,
      "test",
      (tx) =>
      paySalaries(tx, { institutionId: a.id, createdBy: SUPER, owed: entry([{ key: "opening" }, 90_00]), what: "November", date: feb(19), from: entry([{ account: bank }, 90_00]) }), // prettier-ignore
    );
    expect(await counts(feb(19))).toEqual({ Salary: [90_00, 0] });
  });
});

describe("the two dates", () => {
  it("an entry without an invoice date counts on the same day by both", async () => {
    await post("adjustment", feb(20), "Fee of the bank", entry([{ key: "bank_charges" }, 7_00], [{ account: bank }, -7_00])); // prettier-ignore
    const both = [await counts(feb(20)), await counts(feb(20), { basis: "invoice" })];
    expect(both).toEqual([{ "Bank charges": [7_00, 0] }, { "Bank charges": [7_00, 0] }]);
  });

  it("an expense paid in February on a January bill is February's by payment, January's by invoice, its VAT too", async () => {
    await add("expense", feb(21), { invoiceDate: jan(28), category: category["Car Fuel"], what: "Fuel", beforeVat: "60", vat: "3", money: bank }); // prettier-ignore
    expect((await counts(feb(21)))["Car Fuel"]).toEqual([60_00, 3_00]);
    expect(await counts(jan(28), { basis: "invoice" })).toEqual({ "Car Fuel": [60_00, 3_00] });
    await closeMonthOf(a, "2026-12");
    await closeMonthOf(a, "2027-01");
    const { months } = await unsettledVat(db(), a.id);
    expect(months).toEqual([
      { month: "2026-12", owed: 0, reclaim: 5_00 }, // what the books opened with
      { month: "2027-01", owed: 0, reclaim: 50_00 + 3_00 },
    ]);
  });
});

describe("what the books must still count to the fils (audit of 2 Jan 2027)", () => {
  const late = (d: number) => feb(20 + d);

  it("an adjustment naming one open bill in two rows counts all of it", async () => {
    const bill = { who: "Example Twice", category: category["Office Items"], beforeVat: "1000", vat: "50" };
    await add("bill", "", { ...bill, invoiceDate: late(1), what: "Desks" });
    const desks = (await open("Desks")).item;
    const rows = [
      [{ item: desks }, 300_00],
      [{ item: desks }, 750_00],
      [{ account: bank }, -1050_00],
    ] as const;
    await post(
      "adjustment",
      late(2),
      "Desks",
      rows.map(([at, fils]): Line => ({ at, fils })),
    );
    expect(await counts(late(2))).toEqual({ "Office Items": [100000, 5000] });
  });

  it("an expense found later and set against a cash difference keeps its VAT in its category", async () => {
    await withActor(SUPER, "test", (tx) =>
      postEntry(
        tx,
        { institutionId: a.id, kind: "cash_difference", entryDate: late(3), what: "Cash difference", createdBy: SUPER },
        cashDifference({ key: "cash" }, -105_00, "Cash difference, 23 Feb"),
      ),
    );
    const short = (await formChoices(db(), a.id)).money.find((m) => m.label === "Cash difference, 23 Feb")!;
    await add("expense", late(4), { money: short.value, category: category["Office Items"], what: "Tape", beforeVat: "100", vat: "5" }); // prettier-ignore
    expect(await counts(late(4))).toMatchObject({ "Office Items": [10000, 500] });
    expect(Object.keys(await counts(late(4)))).toHaveLength(2); // and the shortage gone, with no row for VAT alone
  });
});
