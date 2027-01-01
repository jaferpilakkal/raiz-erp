import "./setup";
import { eq, inArray, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/authz";
import type { FormKind } from "@/lib/books/forms";
import { move } from "@/lib/books/rules";
import { formChoices } from "@/lib/db/books/add";
import { enteredByOther, entriesList, entryFilters } from "@/lib/db/books/entries";
import { db } from "@/lib/db/client";
import { bookAccount, bookEntry, exportLog, institution } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { formatMonth } from "@/lib/format";
import type { EntryFilters } from "@/lib/validators/books";
import { postEntry } from "@/lib/workflows/books/post";
import { csvRows, xlsxRows } from "../xlsx";
import {
  ago,
  balance,
  cleanBooks,
  close,
  closeMonthOf,
  entries,
  paid,
  pupil,
  SUPER,
  TODAY,
  testBooks,
  type TestBooks,
} from "./books";
import { clearExports } from "./forms";
import { rolesFor } from "./users";

// M17 task 8, Entries (A3): the list, its filters and export, and Reverse through its real action.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { addEntryAction, reverseEntryAction } = await import("@/lib/actions/books");
const { GET } = await import("@/app/api/books/[list]/export/route");

const as = (role: Role, ...institutionIds: string[]) =>
  (session.user = { id: SUPER, ...rolesFor(role, institutionIds), isActive: true, institutionIds, fullName: "Test", email: null }); // prettier-ignore
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const add = async (b: TestBooks, kind: FormKind, fields: Record<string, string>) => {
  const r = await addEntryAction(b.id, undefined, form({ form: kind, date: TODAY, ...fields }));
  if (!r.ok) throw new Error(r.error.code);
};
const reverse = async (b: TestBooks, entryId: string, reason = "Entered twice") => {
  const r = await reverseEntryAction(b.id, undefined, form({ entryId, reason }));
  return r.ok ? "ok" : r.error.code;
};
const ALL: EntryFilters = { month: null };
const list = (b: TestBooks, f: Partial<EntryFilters> = {}) => entriesList(db(), b.id, { ...ALL, ...f });
const named = async (b: TestBooks, what: string) => (await list(b)).find((e) => e.what === what && !e.reverses)!;

let a: TestBooks;
let b: TestBooks;
let c: TestBooks; // for its VAT alone
let bank: string;
let printer: string;

beforeAll(async () => {
  [a, b, c] = [await testBooks("ENTA", ago(60)), await testBooks("ENTB", ago(60)), await testBooks("ENTC", ago(60))];
  bank = await withActor(SUPER, "test", async (tx) => {
    const [{ id }] = await tx
      .insert(bookAccount)
      .values({ institutionId: a.id, type: "bank", name: "Example Bank" })
      .returning({ id: bookAccount.id });
    return id;
  });
  const accounts = await db()
    .select()
    .from(bookAccount)
    .where(inArray(bookAccount.institutionId, [a.id, b.id]));
  const of = (b: TestBooks, name: string) => accounts.find((x) => x.institutionId === b.id && x.name === name)!.id;
  printer = of(a, "Utilities - Printer");
  as("accountant", a.id);
  await add(a, "transfer", { money: a.account.cash, to: bank, amount: "100" });
  await add(a, "expense", {
    category: printer,
    what: "Printer toner",
    purchasedFrom: "Example Office Supplies",
    money: bank,
    beforeVat: "1,000",
    vat: "50",
    deduction: "50",
    deductionReason: "Discount at the till",
    extra: "10",
    extraReason: "Delivery",
  });
  await add(a, "bill", { who: "Example Stationers", date: ago(40), category: printer, what: "Exercise books", beforeVat: "420", vat: "21" }); // prettier-ignore
  await add(a, "paid_for_other", {
    category: of(b, "Cleaning Items"),
    what: "Cleaning items",
    money: bank,
    beforeVat: "1,000",
    vat: "50",
  });
  await paid(await pupil(a.id), 1050, ago(1));
});
beforeEach(() => void as("accountant", a.id));
afterAll(async () => {
  await clearExports(sql`what = 'book_entries'`);
  await cleanBooks([a.id, b.id, c.id]);
});

describe("the list", () => {
  it("shows the newest first, each with its facts and both sides", async () => {
    const rows = await list(a);
    expect(rows.map((e) => e.date)).toEqual(rows.map((e) => e.date).sort().reverse()); // prettier-ignore
    expect(rows).toHaveLength(5);
    expect(await named(a, "Printer toner")).toMatchObject({
      kind: "expense",
      fils: 1010_00,
      details: ["Printer toner", "Example Office Supplies", "Utilities - Printer", "from Example Bank"],
      to: [{ name: "Utilities - Printer", fils: 960_00 }, { name: "VAT receivable", fils: 50_00 }], // prettier-ignore
      from: [{ name: "Example Bank", fils: 1010_00 }],
      bill: { beforeVat: 1000_00, vat: 50_00, deduction: 50_00, extra: 10_00 },
      deductionReason: "Discount at the till",
      hasPhoto: false,
      reverses: null,
      reversedOn: null,
    });
    expect((await named(a, "Exercise books")).from).toEqual([
      { name: "Bills payable: Example Stationers", fils: 441_00 },
    ]);
    const fee = rows.find((e) => e.kind === "fee")!;
    expect(fee.details).toEqual([fee.what, expect.stringMatching(/^Example BOOKS-/), "into Cash in hand"]);
  });

  it("is narrowed by month, category, account and who it was with", async () => {
    const whats = async (f: Partial<EntryFilters>) => (await list(a, f)).map((e) => e.what).sort();
    expect(await whats({ month: ago(40).slice(0, 7) })).toContain("Exercise books");
    expect(await whats({ month: ago(40).slice(0, 7) })).not.toContain("Printer toner");
    expect(await whats({ category: printer })).toEqual(["Exercise books", "Printer toner"]);
    expect(await whats({ account: a.account.bills })).toEqual(["Exercise books"]);
    expect(await whats({ who: "Example Office Supplies" })).toEqual(["Printer toner"]);
    expect(await whats({ who: "Example Stationers" })).toEqual(["Exercise books"]);
    expect(await whats({ who: "Nobody" })).toEqual([]);
    // the VAT tick of the expense; what was paid for the other institution is theirs, and a fee has none
    expect(await whats({ tick: "with" })).toEqual(["Exercise books", "Printer toner"]);
    expect(await whats({ tick: "no" })).toEqual([]);
    expect((await list(b, { tick: "with" })).map((e) => [e.kind, e.spent])).toEqual([["paid_by_other", 1050_00]]);
    expect(await list(a, { month: null })).not.toHaveLength(0);
    expect(await entriesList(db(), a.id, ALL, 2)).toHaveLength(2);
  });

  it("offers every month since the start, and everybody named", async () => {
    const { months, who, categories, accounts } = await entryFilters(db(), a.id, TODAY);
    expect([months[0], months.at(-1)]).toEqual([TODAY.slice(0, 7), ago(60).slice(0, 7)]);
    const [other] = await db().select().from(institution).where(eq(institution.id, b.id));
    expect(who).toEqual(
      ["Example Office Supplies", "Example Stationers", other.name].sort((x, y) => x.localeCompare(y)),
    );
    expect(categories.map((c) => c.label)).toContain("Fees");
    expect(accounts.map((c) => c.label)).toContain("Example Bank");
  });
});

describe("Reverse", () => {
  it("adds the opposite entry today, once; the first one stays", async () => {
    const toner = await named(a, "Printer toner");
    const before = await balance(a, "vat_reclaim");
    expect(await reverse(a, toner.id, " ")).toBe("invalid");
    expect(await reverse(a, toner.id)).toBe("ok");
    expect((await entries(a.id)).filter((e) => e.kind === "reversal")).toEqual([
      {
        kind: "reversal",
        day: TODAY,
        late: false,
        lines: { "Example Bank": 1010, "Utilities - Printer": -960, vat_reclaim: -50 },
      },
    ]);
    expect(await balance(a, "vat_reclaim")).toBe(before - 50);
    expect((await named(a, "Printer toner")).reversedOn).toBe(TODAY);
    const undo = (await list(a)).find((e) => e.reverses)!;
    expect(undo).toMatchObject({ note: "Entered twice", reverses: { kind: "expense", date: TODAY } });
    // with the expense in "With VAT", and off its total
    const ticked = (await list(a, { tick: "with" })).filter((e) => e.what === toner.what);
    expect(ticked.map((e) => e.spent).sort((x, y) => x - y)).toEqual([-1010_00, 1010_00]);
    expect(await reverse(a, toner.id)).toBe("book_entry_reverses_id_unique");
    expect(await reverse(a, undo.id)).toBe("not_by_hand");
  });

  it("refuses what Raiz posted, and an entry of another institution", async () => {
    const fee = (await list(a)).find((e) => e.kind === "fee")!;
    expect(await reverse(a, fee.id)).toBe("not_by_hand");
    const theirs = (await list(b))[0];
    expect(theirs.kind).toBe("paid_by_other");
    expect(await reverse(a, theirs.id)).toBe("not_by_hand");
    expect(await reverse(b, theirs.id)).toBe("out_of_scope");
    as("admission_officer", a.id);
    expect(await reverse(a, (await named(a, "Exercise books")).id)).toBe("out_of_scope");
  });

  it("leaves an adjustment entry to the super admin, who made it", async () => {
    const c = await testBooks("ENTC", ago(60));
    const id = await withActor(SUPER, "test", (tx) =>
      postEntry(
        tx,
        {
          institutionId: c.id,
          kind: "adjustment",
          entryDate: TODAY,
          what: "Adjustment",
          note: "Auditor",
          createdBy: SUPER,
        },
        move({ key: "others" }, { key: "cash" }, 100),
      ),
    );
    as("accountant", c.id);
    expect(await reverse(c, id)).toBe("super_admin");
    as("super_admin");
    expect(await reverse(c, id)).toBe("ok");
    await cleanBooks([c.id]);
  });

  it("refuses a bill already paid, until the payment is reversed", async () => {
    const bill = await named(a, "Exercise books");
    const item = (await formChoices(db(), a.id)).open.find((o) => o.what === "Exercise books")!;
    await add(a, "pay_bill", { party: item.partyId!, [`item.${item.item}`]: "on", money: bank, amount: "100" });
    expect(await reverse(a, bill.id)).toBe("books_item_passed");
    const payment = (await list(a)).find((e) => e.kind === "pay_bill")!;
    expect(await reverse(a, payment.id)).toBe("ok");
    expect(await reverse(a, bill.id)).toBe("ok");
    expect(await balance(a, "bills")).toBe(0);
  });

  it("reverses both books of what was paid for the other institution", async () => {
    expect([await balance(a, "other_owes"), await balance(b, "owe_other")]).toEqual([1050, -1050]);
    expect(await reverse(a, (await named(a, "Cleaning items")).id)).toBe("ok");
    expect([await balance(a, "other_owes"), await balance(b, "owe_other")]).toEqual([0, 0]);
    const pairs = await db()
      .select()
      .from(bookEntry)
      .where(inArray(bookEntry.institutionId, [a.id, b.id]));
    const undone = pairs.filter((e) => e.kind === "reversal" && e.pairId);
    expect(undone).toHaveLength(2);
    expect(undone[0].pairId).toBe(undone[1].pairId);
    expect(undone.map((e) => e.id)).toContain(undone[0].pairId); // one of the two, by key (DR-58)
    // theirs to look at: the reversal alone, the entry it undoes is settled (DR-80)
    expect((await enteredByOther(db(), b.id)).map((e) => [e.kind, e.what])).toEqual([["reversal", "Cleaning items"]]);
    expect(await enteredByOther(db(), a.id)).toEqual([]);
  });

  it("gives back the months a VAT payment settled, to be settled again (E5, E6)", async () => {
    const month = ago(60).slice(0, 7);
    await closeMonthOf(c, month);
    as("accountant", c.id);
    const settle = (form: FormKind) => add(c, form, { amount: "10", money: c.account.cash!, [`month.${month}`]: "on" });
    const left = async () => (await formChoices(db(), c.id)).vat.months.map((m) => m.month);
    await settle("vat_paid");
    const [first] = await list(c);
    expect(first).toMatchObject({ kind: "vat_paid", what: formatMonth(month), fils: 10_00 });
    expect(await left()).toEqual([]);
    expect(await reverse(c, first!.id)).toBe("ok");
    expect(await left()).toEqual([month]);
    await settle("vat_refunded");
    expect(await reverse(c, first!.id)).toBe("book_entry_reverses_id_unique");
    expect(await left()).toEqual([]); // the second one keeps it
  });

  it("shows what a VAT payment came to when a cash difference stands in for its money", async () => {
    const month = ago(60).slice(0, 7);
    as("accountant", c.id);
    expect(await reverse(c, (await list(c)).find((e) => e.kind === "vat_refunded")!.id)).toBe("ok");
    await close(c, ago(1), -10_00); // 10.00 short: it was the VAT, paid in cash
    const short = (await formChoices(db(), c.id)).money.find((m) => m.left === 10_00)!;
    await add(c, "vat_paid", { amount: "10", money: short.value, [`month.${month}`]: "on" });
    const paid = (await list(c)).find((e) => e.kind === "vat_paid" && !e.reversedOn)!;
    expect(paid.fils).toBe(10_00);
    expect(await reverse(c, paid.id)).toBe("ok");
    expect((await list(c)).find((e) => e.reverses?.kind === "vat_paid" && e.date === TODAY)!.fils).toBe(10_00);
  });

  it("waits for tomorrow once today is closed, a bank entry too", async () => {
    await add(a, "other_income", { category: a.account.fees, money: bank, beforeVat: "10" });
    const transfer = (await list(a)).find((e) => e.kind === "transfer")!;
    const income = (await list(a)).find((e) => e.kind === "other_income")!;
    await close(a, TODAY);
    expect(await reverse(a, transfer.id)).toBe("books_day_closed");
    expect(await reverse(a, income.id)).toBe("books_day_closed");
  });
});

describe("the export", () => {
  const get = (q: Record<string, string>) =>
    GET(new NextRequest(`http://localhost/api/books/entries/export?${new URLSearchParams(q)}`), {
      params: Promise.resolve({ list: "entries" }),
    });

  it("holds the filtered list in fils, as a CSV and as numbers in Excel, and is recorded", async () => {
    const csv = await get({ institution: a.id, month: "all", category: printer });
    expect(csv.headers.get("content-disposition")).toContain("entries.csv");
    const rows = csvRows(await csv.text());
    expect(rows[0].slice(0, 5)).toEqual(["Date", "Bill / invoice date", "What", "Details", "Person or supplier"]);
    const toner = rows.find((r) => r[3] === "Printer toner" && r[2].startsWith("Expense"))!;
    expect(toner[2]).toBe("Expense (reversed)");
    expect(toner[1]).toBe(toner[0]);
    expect(toner.slice(5, 8)).toEqual(["Utilities - Printer 960.00; VAT receivable 50.00", "Example Bank", "1010.00"]);

    const xlsx = await get({ institution: a.id, month: "all", format: "xlsx" });
    const sheet = xlsxRows(Buffer.from(await xlsx.arrayBuffer()));
    expect(sheet.find((r) => r[3] === "Exercise books")![7]).toBe("441");

    const logged = await db().select().from(exportLog).where(eq(exportLog.what, "book_entries")).orderBy(exportLog.at);
    expect(logged).toHaveLength(2);
    expect(logged[0].filters).toMatchObject({ institutionId: a.id, category: printer, format: "csv" });
  });

  it("is refused for another institution's books, and for whoever keeps none", async () => {
    expect((await get({ institution: b.id })).status).toBe(403);
    as("admission_officer", a.id);
    expect((await get({ institution: a.id })).status).toBe(403);
    session.user = null;
    expect((await get({ institution: a.id })).status).toBe(401);
  });
});
