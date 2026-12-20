import "./setup";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { owedRows } from "@/lib/books/owed";
import { openingInput } from "@/lib/validators/books";
import { formToObject } from "@/lib/validators/masters";
import { formChoices } from "@/lib/db/books/add";
import { bookList, bookOf, moneyAccounts, owedItems } from "@/lib/db/books/owed";
import { db } from "@/lib/db/client";
import { bookAccount, exportLog } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { saveOpening } from "@/lib/workflows/books/setup";
import { csvRows } from "../xlsx";
import { ago, cleanBooks, opened, paid, pupil, SUPER, TODAY, testBooks, type TestBooks } from "./books";
import { authUserFor } from "./users";

// M17 task 11, Owed (A6) and the books (A7): an opening list, then entries through the real Add action.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { addEntryAction, saveSupplierAction } = await import("@/lib/actions/books");
const { unlockAction } = await import("@/lib/actions/unlock");
const { GET } = await import("@/app/api/books/[list]/export/route");

const GO_LIVE = ago(40);
let a: TestBooks;
let b: TestBooks;
let bank = "";
let printer = "";
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const add = async (kind: string, fields: Record<string, string>) => {
  const r = await addEntryAction(a.id, undefined, form({ form: kind, ...fields }));
  if (!r.ok) throw new Error(`${kind}: ${r.error.message}`);
};
const owed = async (side: "owed_to" | "owed_by") =>
  owedRows(await owedItems(db(), a.id, side), TODAY).map((r) => [r.who, r.for, r.age, r.fils]);
const party = async (who: string) => (await formChoices(db(), a.id)).open.find((o) => o.who === who)!.partyId!;
const book = async (id: string, month: string | null = null) => (await bookOf(db(), a.id, id, month))!;

beforeAll(async () => {
  a = await testBooks("BKO", null);
  b = await testBooks("BKP", GO_LIVE);
  session.user = authUserFor(SUPER, "accountant", a.id);
  const [row] = await withActor(SUPER, "test", (tx) =>
    tx
      .insert(bookAccount)
      .values({ institutionId: a.id, type: "bank", name: "Example Bank" })
      .returning({ id: bookAccount.id }),
  );
  bank = row.id;
  const list = form({
    institutionId: a.id,
    goLive: GO_LIVE,
    [`balance.${a.account.cash}`]: "2,000.00",
    [`balance.${bank}`]: "150,000.00",
    "row.0.kind": "deposits_paid",
    "row.0.who": "Example Landlord",
    "row.0.what": "Ejari",
    "row.0.amount": "10,000.00",
    "row.1.kind": "bills",
    "row.1.who": "Example Bus Company",
    "row.1.what": "August transport",
    "row.1.amount": "3,150.00",
  });
  expect(await saveOpening(SUPER, openingInput.parse(formToObject(list)), TODAY)).toEqual({ ok: true });
  const accounts = await db().select().from(bookAccount).where(eq(bookAccount.institutionId, a.id));
  printer = accounts.find((x) => x.name === "Utilities - Printer")!.id;

  await add("bill", { date: ago(14), who: "Example Bus Company", category: printer, what: "September bill", reference: "2291", beforeVat: "2,200", vat: "110" }); // prettier-ignore
  const bus = await party("Example Bus Company");
  const [august] = (await formChoices(db(), a.id)).open.filter((o) => o.partyId === bus);
  await add("pay_bill", { date: ago(10), party: bus, [`item.${august.item}`]: "on", amount: "3,150", money: bank });
  await add("income_later", { date: ago(4), who: "Community Club Example", category: a.account.others, beforeVat: "800", vat: "40", note: "Hall hire" }); // prettier-ignore
  await add("expense", { date: ago(3), category: printer, what: "Printer toner", money: a.account.cash, beforeVat: "84" }); // prettier-ignore
  const child = await pupil(a.id);
  await paid(child, 1050, ago(2));
  await paid(child, 525, ago(2));
}, 60_000);
afterAll(() => cleanBooks([a.id, b.id]));

describe("Owed (A6)", () => {
  it("lists who owes the school and whom it owes, with how long", async () => {
    expect(await owed("owed_to")).toEqual([
      ["Example Landlord", "Deposit paid: Ejari", "from go-live", 10_000_00],
      ["Community Club Example", "Hall hire", "4 days", 840_00],
    ]);
    expect(await owed("owed_by")).toEqual([["Example Bus Company", "September bill", "14 days", 2310_00]]);
    expect(await owedItems(db(), b.id, "owed_to")).toEqual([]);
  });
});

describe("the books (A7)", () => {
  it("gives every money account its balance at go-live and today", async () => {
    expect((await moneyAccounts(db(), a.id, TODAY)).map((m) => [m.name, m.start, m.now])).toEqual([
      ["Cash in hand", 2000_00, 2000_00 - 84_00 + 1575_00],
      ["Example Bank", 150_000_00, 146_850_00],
    ]);
  });

  it("reads the cash book line by line, a day's fees as one", async () => {
    const { rows, closing, balanceIs } = await book(a.account.cash);
    expect(rows.map((r) => [r.kind, r.receipts, r.fils, r.balance])).toEqual([
      ["opening", undefined, 2000_00, 2000_00],
      ["expense", undefined, -84_00, 1916_00],
      ["fee", 2, 1575_00, 3491_00],
    ]);
    expect([closing, balanceIs]).toEqual([3491_00, null]);
    expect(rows[1].details).toEqual(["Printer toner", "Utilities - Printer"]);
  });

  it("brings forward what came before the month", async () => {
    const month = ago(2).slice(0, 7);
    const all = await book(a.account.cash);
    const one = await book(a.account.cash, month);
    const before = all.rows.filter((r) => r.date < `${month}-01`);
    expect(one.forward).toBe(before.at(-1)?.balance ?? 0);
    expect(one.rows).toHaveLength(all.rows.length - before.length);
    expect(one.closing).toBe(all.closing);
  });

  it("reads a supplier's, a customer's and a category's book the way it grows", async () => {
    const bus = await book(await party("Example Bus Company"));
    expect(bus.rows.map((r) => [r.kind, r.fils, r.balance])).toEqual([
      ["opening", 3150_00, 3150_00],
      ["bill", 2310_00, 5460_00],
      ["pay_bill", -3150_00, 2310_00],
    ]);
    expect(bus.balanceIs).toBe("what the school owes them");
    const club = await book(await party("Community Club Example"));
    expect([club.closing, club.balanceIs]).toEqual([840_00, "what they owe the school"]);
    expect((await book(printer)).closing).toBe(2200_00 + 84_00);
    expect((await book(a.account.fees)).closing).toBe(1500_00);
  });

  it("offers every book of these books, and no other", async () => {
    const groups = await bookList(db(), a.id);
    expect(groups.map((g) => g.title)).toEqual([
      "Money accounts",
      "People and suppliers",
      "Income and expenses",
      "Other accounts",
    ]);
    expect(groups[1].books.map((x) => x.label)).toContain("Example Bus Company");
    expect(await bookOf(db(), a.id, b.account.cash, null)).toBeNull();
  });

  it("a supplier takes a new name behind the switch, everywhere at once", async () => {
    const bus = await party("Example Bus Company");
    const club = await party("Community Club Example");
    const rename = async (f: Record<string, string>) => saveSupplierAction(a.id, form(await opened(f)));
    expect(await unlockAction("books", "supplier", a.id)).toEqual({ ok: true });
    expect(await rename({ [`name.${bus}`]: "Community Club Example", [`active.${bus}`]: "on" })).toMatchObject({
      ok: false,
      error: { code: "book_party_name" },
    });
    expect(await rename({ [`name.${bus}`]: "Example Transport", [`active.${bus}`]: "on" })).toMatchObject({ ok: true });
    expect((await owed("owed_by"))[0][0]).toBe("Example Transport");
    expect((await book(club)).name).toBe("Community Club Example");
    // switched off, the name is no longer offered; what is owed stays
    expect(await rename({ [`name.${bus}`]: "Example Transport" })).toMatchObject({ ok: true });
    expect((await formChoices(db(), a.id)).known).not.toContain("Example Transport");
    expect(await owed("owed_by")).toHaveLength(1);
  });
});

describe("their exports", () => {
  const get = (list: string, q: Record<string, string>) =>
    GET(new NextRequest(`http://localhost/api/books/${list}/export?${new URLSearchParams(q)}`), {
      params: Promise.resolve({ list }),
    });

  it("holds the list with its total, and the book with its balances", async () => {
    const owedTo = csvRows(await (await get("owed-to-the-school", { institution: a.id })).text());
    expect(owedTo.at(-1)).toEqual(["Total", "", "", "", "", "", "10840.00"]);
    const young = csvRows(await (await get("owed-to-the-school", { institution: a.id, age: "under30" })).text());
    expect(young.at(-1)!.at(-1)).toBe("840.00");
    const cash = csvRows(await (await get("book", { institution: a.id, of: a.account.cash, month: "all" })).text());
    expect(cash[0]).toEqual(["Date", "What", "Details", "In", "Out", "Balance"]);
    expect(cash.at(-1)).toEqual([ago(2), "Fee payments, 2 receipts", "", "1575.00", "", "3491.00"]);
    const logged = await db().select().from(exportLog).where(eq(exportLog.what, "book_book"));
    expect(logged.at(-1)?.filters).toMatchObject({ institutionId: a.id, of: a.account.cash });
  });

  it("answers nothing for another institution's account or an unknown list", async () => {
    expect((await get("book", { institution: a.id, of: b.account.cash })).status).toBe(404);
    expect((await get("nothing", { institution: a.id })).status).toBe(404);
    expect((await get("book", { institution: b.id, of: b.account.cash })).status).toBe(403);
  });
});

describe("a customer who is a supplier too", () => {
  it("says who owes whom by the balance, for a customer the school owes more", async () => {
    const club = await party("Community Club Example");
    const bill = { who: "Community Club Example", category: printer, what: "Posters" };
    await add("bill", { ...bill, date: TODAY, reference: "77", beforeVat: "900" });
    expect(await book(club)).toMatchObject({ closing: 60_00, balanceIs: "what the school owes them" });
    await add("income_later", {
      date: TODAY,
      who: "Community Club Example",
      category: a.account.others,
      beforeVat: "100",
      note: "Hall hire",
    });
    expect(await book(club)).toMatchObject({ closing: 40_00, balanceIs: "what they owe the school" });
  });
});
