import { transactions } from "@/lib/db/books/sheet";
import { formatDate } from "@/lib/format";
import "./setup";
import { eq, inArray, sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/authz";
import { nextMonth } from "@/lib/books/dates";
import { type FormKind } from "@/lib/books/forms";
import { formChoices } from "@/lib/db/books/add";
import { db } from "@/lib/db/client";
import { enteredByOther } from "@/lib/db/books/entries";
import { bookAccount, bookEntry, bookEntryCheck, bookParty } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { payOutAdvance } from "@/lib/workflows/books/people";
import { postEntry } from "@/lib/workflows/books/post";
import { reverseEntry } from "@/lib/workflows/books/reverse";
import { stagePart } from "@/lib/workflows/uploads";
import { ago, balance, cleanBooks, close, closeMonthOf, entries, SUPER, TODAY, testBooks, type TestBooks } from "./books"; // prettier-ignore
import { cleanStaff, listItem, personOf as personOfStaff, testStaff } from "./staff";
import { rolesFor } from "./users";

// M17 task 6, Add: the eight money-out forms through their real action, with only the session stubbed.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const nav = vi.hoisted(() => ({ to: "" }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => void (nav.to = to) }));
// Storage in memory: CI's check job has no Storage key
const storage = vi.hoisted(() => new Map<string, Buffer>());
vi.mock("@/lib/auth/supabase", async (real) => ({
  ...(await real<typeof import("@/lib/auth/supabase")>()),
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: Buffer) => (storage.set(`${bucket}/${path}`, body), { error: null }),
        download: async (path: string) => {
          const b = storage.get(`${bucket}/${path}`);
          return b ? { data: new Blob([new Uint8Array(b)]), error: null } : { data: null, error: new Error("none") };
        },
        remove: async (paths: string[]) => (paths.forEach((p) => storage.delete(`${bucket}/${p}`)), { error: null }),
        createSignedUrl: async (path: string) =>
          storage.has(`${bucket}/${path}`)
            ? { data: { signedUrl: `http://localhost/signed/${path}` }, error: null }
            : { data: null, error: new Error("none") },
      }),
    },
  }),
}));
const { addAdjustmentAction, addEntryAction, lookAtEntryAction } = await import("@/lib/actions/books");
const { GET } = await import("@/app/api/books/bill/[id]/route");

const as = (role: Role, ...institutionIds: string[]) =>
  (session.user = { id: SUPER, ...rolesFor(role, institutionIds), isActive: true, institutionIds, fullName: "Test", email: null }); // prettier-ignore
/** Saves a form as the page sends it, dated today unless told otherwise; "ok" or the refusal's code. */
async function add(b: TestBooks, kind: FormKind, fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ form: kind, date: TODAY, ...fields })) f.set(k, v);
  const r = await addEntryAction(b.id, undefined, f);
  return r.ok ? "ok" : r.error.code;
}
const last = async (b: TestBooks) => (await entries(b.id)).at(-1)!;
const rows = (b: TestBooks) =>
  db().select().from(bookEntry).where(eq(bookEntry.institutionId, b.id)).orderBy(bookEntry.createdAt);

let a: TestBooks; // the school
let b: TestBooks; // the other institution
let bank: string;
let printer: string;
let theirCleaning: string;
const made: string[] = [];

/** A category or money account of the institution, by name. */
const account = async (of: TestBooks, name: string) =>
  (await db().select().from(bookAccount).where(eq(bookAccount.institutionId, of.id))).find((x) => x.name === name)!.id;
const open = async (of: TestBooks, what: string) => (await formChoices(db(), of.id)).open.find((o) => o.what === what)!;

beforeAll(async () => {
  [a, b] = [await testBooks("ADDA", ago(40)), await testBooks("ADDB", ago(40))];
  made.push(a.id, b.id);
  bank = await withActor(SUPER, "test", async (tx) => {
    const [{ id }] = await tx
      .insert(bookAccount)
      .values({ institutionId: a.id, type: "bank", name: "Example Bank" })
      .returning({ id: bookAccount.id });
    await tx.insert(bookParty).values({ institutionId: a.id, kind: "director", name: "Khalid Example" });
    // money to spend, two bills, a person's outlay and a deposit held
    const party = async (name: string) =>
      (
        await tx
          .insert(bookParty)
          .values({ institutionId: a.id, kind: "outside", name })
          .returning({ id: bookParty.id })
      )[0].id;
    const bus = await party("Example Bus Company");
    const opens = (key: "bills" | "owe_people" | "deposits_held", what: string, partyId: string, fils: number, dueOn?: string) =>
      ({ at: { opens: { key, what, partyId, dueOn } }, fils: -fils }); // prettier-ignore
    await postEntry(
      tx,
      { institutionId: a.id, kind: "opening", entryDate: ago(40), what: "Opening balances", createdBy: SUPER },
      [
        { at: { account: id }, fils: 100_000_00 },
        { at: { key: "cash" }, fils: 5_000_00 },
        opens("bills", "September", bus, 2310_00, ago(5)),
        opens("bills", "October", bus, 2310_00, TODAY),
        opens("owe_people", "Printer ink", await party("Sara Example"), 200_00),
        opens("deposits_held", "Canteen contract", await party("Example Canteen Services"), 2000_00),
        { at: { key: "opening" }, fils: -98_180_00 },
      ],
    );
    return id;
  });
  [printer, theirCleaning] = [await account(a, "Utilities - Printer"), await account(b, "Cleaning Items")];
});
beforeEach(() => void as("accountant", a.id));
afterAll(async () => {
  await cleanStaff(made);
  await cleanBooks(made);
});

describe("the forms between this school's own accounts", () => {
  it("expense: the category counts the net less the VAT, and the bill's figures are kept as typed", async () => {
    const fields = {
      category: printer,
      what: "Printer toner",
      purchasedFrom: "Example Office Supplies",
      money: bank,
      beforeVat: "1,000.00",
      vat: "50.00",
      deduction: "50",
      deductionReason: "Discount at the till",
      extra: "10",
      extraReason: "Delivery",
    };
    expect(await add(a, "expense", fields)).toBe("ok");
    expect(await last(a)).toMatchObject({
      kind: "expense",
      day: TODAY,
      lines: { "Utilities - Printer": 960, vat_reclaim: 50, "Example Bank": -1010 },
    });
    expect((await rows(a)).at(-1)).toMatchObject({
      what: "Printer toner",
      purchasedFrom: "Example Office Supplies",
      beforeVatFils: 1000_00,
      vatFils: 50_00,
      deductionFils: 50_00,
      deductionReason: "Discount at the till",
      extraFils: 10_00,
      extraReason: "Delivery",
    });
    // whichever amount was typed, both are sent and have to say the same
    const { deduction: _, deductionReason: __, extra: ___, extraReason: ____, ...plain } = fields;
    expect(await add(a, "expense", { ...plain, total: "1,050.01" })).toBe("invalid");
  });

  it("pay a bill: all of the first and part of the second, then never more than is left", async () => {
    const [sep, oct] = [await open(a, "September"), await open(a, "October")];
    const both = { party: sep.partyId!, [`item.${sep.item}`]: "on", [`item.${oct.item}`]: "on", money: bank };
    expect(await add(a, "pay_bill", { ...both, amount: "3,000.00" })).toBe("ok");
    expect(await last(a)).toMatchObject({ kind: "pay_bill", lines: { bills: 3000, "Example Bank": -3000 } });
    const left = (await formChoices(db(), a.id)).open.filter((o) => o.key === "bills");
    expect(left.map((o) => [o.what, o.fils])).toEqual([["October", -1620_00]]);
    expect(await add(a, "pay_bill", { party: oct.partyId!, [`item.${oct.item}`]: "on", money: bank, amount: "1,620.01" })).toBe("more_than_open"); // prettier-ignore
  });

  it("repay a person: refuses more than the school owes them", async () => {
    const { partyId } = await open(a, "Printer ink");
    const fields = { party: partyId!, money: a.account.cash };
    expect(await add(a, "repay_person", { ...fields, amount: "200.01" })).toBe("more_than_open");
    expect(await add(a, "repay_person", { ...fields, amount: "200" })).toBe("ok");
    expect((await last(a)).lines).toEqual({ owe_people: 200, cash: -200 });
    expect(await add(a, "repay_person", { ...fields, amount: "1" })).toBe("more_than_open");
  });

  it("transfer, money to a person, deposit paid, return a deposit", async () => {
    expect(await add(a, "transfer", { money: a.account.cash, to: bank, amount: "1,000", note: "Cash taken to the bank" })).toBe("ok"); // prettier-ignore
    expect((await last(a)).lines).toEqual({ cash: -1000, "Example Bank": 1000 });

    const khalid = (await formChoices(db(), a.id)).people.find((p) => p.name === "Khalid Example")!;
    expect(khalid.kind).toBe("director");
    expect(await add(a, "to_person", { person: khalid.value, amount: "500", money: bank, what: "Personal purchase" })).toBe("ok"); // prettier-ignore
    expect((await last(a)).lines).toEqual({ people_owe: 500, "Example Bank": -500 });
    expect(await open(a, "Personal purchase")).toMatchObject({ who: "Khalid Example", fils: 500_00 });

    expect(await add(a, "deposit_paid", { who: "Example Landlord", what: "Ejari deposit", amount: "1,500", money: bank })).toBe("ok"); // prettier-ignore
    expect((await last(a)).lines).toEqual({ deposits_paid: 1500, "Example Bank": -1500 });

    const { partyId } = await open(a, "Canteen contract");
    expect(await add(a, "deposit_return", { party: partyId!, amount: "2,000", money: bank })).toBe("ok");
    expect((await last(a)).lines).toEqual({ deposits_held: 2000, "Example Bank": -2000 });
  });

  it("finds a name typed before, whatever its letter case", async () => {
    expect(await add(a, "deposit_paid", { who: "example landlord", what: "Second deposit", amount: "100", money: bank })).toBe("ok"); // prettier-ignore
    expect((await open(a, "Second deposit")).partyId).toBe((await open(a, "Ejari deposit")).partyId);
  });

  it("moves money to To check only with a note", async () => {
    const fields = { money: bank, to: "to_check", amount: "90" };
    expect(await add(a, "transfer", fields)).toBe("no_note");
    expect(await add(a, "transfer", { ...fields, note: "Chargeback, receipt 12" })).toBe("ok");
    expect(await open(a, "Chargeback, receipt 12")).toMatchObject({ key: "to_check", fils: 90_00 });
    // offered afterwards as a place the money comes from, named as what it is
    const stands = (await formChoices(db(), a.id)).money.find((m) => m.left === 90_00);
    expect(stands?.label).toBe("Unmatched: Chargeback, receipt 12");
  });
});

describe("money in", () => {
  it("other income: the VAT goes to VAT owed; Others needs a note, fees taken outside Raiz do not", async () => {
    const fields = { money: bank, beforeVat: "1,200.00", vat: "60.00" };
    expect(await add(a, "other_income", { ...fields, category: a.account.others })).toBe("no_note");
    expect(await add(a, "other_income", { ...fields, category: a.account.others, note: "Hall hire" })).toBe("ok");
    expect((await last(a)).lines).toEqual({ "Example Bank": 1260, others: -1200, vat_owed: -60 });
    expect(await add(a, "other_income", { ...fields, category: a.account.fees })).toBe("ok");
    expect((await last(a)).lines).toEqual({ "Example Bank": 1260, fees: -1200, vat_owed: -60 });
    expect(await add(a, "other_income", { ...fields, category: printer, note: "x" })).toBe("not_offered");
    // a category the school added needs no note (DR-18)
    const [{ id: rent }] = await withActor(
      SUPER,
      "test",
      (tx) =>
      tx.insert(bookAccount).values({ institutionId: a.id, type: "income", name: "Rent" }).returning({ id: bookAccount.id }), // prettier-ignore
    );
    expect(await add(a, "other_income", { ...fields, category: rent })).toBe("ok"); // beside the expense category Rent
    expect((await last(a)).lines).toEqual({ "Example Bank": 1260, Rent: -1200, vat_owed: -60 });
  });

  it("income to collect later counts now, and is paid later in parts, never more than is owed", async () => {
    const hall = {
      who: "Community Club Example",
      dueOn: ago(-11),
      category: a.account.others,
      beforeVat: "800",
      vat: "40",
      note: "Hall hire, club",
    };
    expect(await add(a, "income_later", hall)).toBe("ok");
    expect((await last(a)).lines).toEqual({ customers: 840, others: -800, vat_owed: -40 });
    const item = await open(a, "Hall hire, club");
    expect(item).toMatchObject({ key: "customers", who: "Community Club Example", dueOn: ago(-11), fils: 840_00 });
    const pay = { party: item.partyId!, [`item.${item.item}`]: "on", money: bank };
    expect(await add(a, "receive_owed", { ...pay, amount: "840.01" })).toBe("more_than_open");
    expect(await add(a, "receive_owed", { ...pay, amount: "500" })).toBe("ok");
    expect((await last(a)).lines).toEqual({ "Example Bank": 500, customers: -500 });
    expect((await open(a, "Hall hire, club")).fils).toBe(340_00);
  });

  it("money back from a person, a deposit back, a deposit taken", async () => {
    const owes = await open(a, "Personal purchase");
    expect(await add(a, "from_person", { party: owes.partyId!, money: bank, amount: "500.01" })).toBe("more_than_open");
    expect(await add(a, "from_person", { party: owes.partyId!, money: bank, amount: "500" })).toBe("ok");
    expect((await last(a)).lines).toEqual({ "Example Bank": 500, people_owe: -500 });

    const { partyId } = await open(a, "Ejari deposit");
    expect(await add(a, "deposit_back", { party: partyId!, money: bank, amount: "1,600" })).toBe("ok"); // both of theirs
    expect((await last(a)).lines).toEqual({ "Example Bank": 1600, deposits_paid: -1600 });

    expect(await add(a, "deposit_taken", { who: "Example Vendor", what: "Shop deposit", money: bank, amount: "750" })).toBe("ok"); // prettier-ignore
    expect((await last(a)).lines).toEqual({ "Example Bank": 750, deposits_held: -750 });
  });
});

describe("no money moving now", () => {
  it("a bill counts on its date and waits in Bills owed with its number and due date", async () => {
    const fields = { who: "Example Stationers", reference: "2291", date: ago(2), dueOn: ago(-6), category: printer, what: "Exercise books", beforeVat: "420", vat: "21" }; // prettier-ignore
    expect(await add(a, "bill", fields)).toBe("ok");
    const entry = (await entries(a.id)).find((e) => e.kind === "bill")!;
    expect(entry).toMatchObject({ day: ago(2), lines: { "Utilities - Printer": 420, vat_reclaim: 21, bills: -441 } });
    expect(await open(a, "Exercise books")).toMatchObject({ who: "Example Stationers", dueOn: ago(-6), fils: -441_00 });
    const [row] = await db().execute<{ reference: string }>(
      sql`select reference from book_item where institution_id = ${a.id} and what = 'Exercise books'`,
    );
    expect(row.reference).toBe("2291");
  });

  it("a bill of a closed month keeps its own date and counts on the first open day", async () => {
    const c = await testBooks("ADDC", ago(70));
    made.push(c.id);
    as("accountant", c.id);
    const old = ago(45);
    await closeMonthOf(c, old.slice(0, 7));
    const fields = { who: "Example Stationers", category: await account(c, "Utilities - Printer"), what: "Old toner", beforeVat: "100" }; // prettier-ignore
    expect(await add(c, "bill", { ...fields, date: "", invoiceDate: old })).toBe("ok");
    const first = `${nextMonth(old.slice(0, 7))}-01`;
    expect((await rows(c)).at(-1)).toMatchObject({ entryDate: first, invoiceDate: old, invoiceCountsOn: first });
  });

  it("an expense a person paid comes off what they owe from Give money to a person, the rest is owed to them", async () => {
    const khalid = (await formChoices(db(), a.id)).people.find((p) => p.name === "Khalid Example")!;
    expect(await add(a, "to_person", { person: khalid.value, amount: "500", money: bank, what: "Company card" })).toBe("ok"); // prettier-ignore
    const given = (await open(a, "Company card")).item;
    // an advance is taken back from salary, never here
    await withActor(
      SUPER,
      "test",
      (tx) =>
      payOutAdvance(tx, { institutionId: a.id, createdBy: SUPER, partyId: khalid.value, fils: 900_00, from: { account: bank }, date: TODAY }), // prettier-ignore
    );
    const paper = { category: printer, what: "Printer paper", money: khalid.value };
    expect(await add(a, "expense", { ...paper, beforeVat: "300", vat: "15" })).toBe("ok");
    expect((await last(a)).lines).toEqual({ "Utilities - Printer": 300, vat_reclaim: 15, people_owe: -315 });
    const left = async () => (await formChoices(db(), a.id)).open.filter((o) => o.who === "Khalid Example").map((o) => [o.key, o.fils]); // prettier-ignore
    expect((await formChoices(db(), a.id)).open.find((o) => o.item === given)!.fils).toBe(185_00);
    expect(await add(a, "expense", { ...paper, what: "Cable", beforeVat: "200" })).toBe("ok");
    expect((await last(a)).lines).toEqual({ "Utilities - Printer": 200, people_owe: -185, owe_people: -15 });
    expect((await left()).sort()).toEqual([["owe_people", -15_00], ["people_owe", 900_00]]); // prettier-ignore
    expect((await rows(a)).at(-1)!.partyId).toBe(khalid.value);
  });

  it("money back from a supplier lowers the category and the VAT, into an account or off their open bill", async () => {
    const toner = { who: "Example Office Supplies", category: printer, beforeVat: "200", vat: "10" };
    expect(await add(a, "from_supplier", { ...toner, money: bank })).toBe("ok");
    expect(await last(a)).toMatchObject({
      kind: "from_supplier",
      lines: { "Example Bank": 210, "Utilities - Printer": -200, vat_reclaim: -10 },
    });
    const bill = await open(a, "Exercise books"); // 441.00 to Example Stationers
    const off = { ...toner, who: "Example Stationers", money: bill.item };
    expect(await add(a, "from_supplier", { ...off, beforeVat: "420.01", vat: "21" })).toBe("more_than_open");
    expect(await add(a, "from_supplier", off)).toBe("ok");
    expect((await last(a)).lines).toEqual({ bills: 210, "Utilities - Printer": -200, vat_reclaim: -10 });
    expect((await open(a, "Exercise books")).fils).toBe(-231_00);
    expect((await rows(a)).at(-1)!.partyId).toBe(bill.partyId);
  });

  it("two people of one name stay two, and a supplier of that name is neither (DR-64)", async () => {
    const jobTitleId = await listItem(a.id, "job_title", "Class teacher");
    const one = await personOfStaff(await testStaff(a.id, { fullName: "Huda Example" }));
    const two = await personOfStaff(await testStaff(a.id, { fullName: "Huda Example", jobTitleId }));
    // the same job and first day as the first one (Codex on #298)
    const email = "huda.third@example.com";
    const three = await personOfStaff(await testStaff(a.id, { fullName: "Huda Example", email }));
    const offered = (await formChoices(db(), a.id)).people.filter((p) => p.name === "Huda Example");
    expect(offered.map((p) => p.value).sort()).toEqual([one, two, three].sort());
    expect(new Set(offered.map((p) => p.label)).size).toBe(3); // told apart on the list
    // the email only for those two: the job says enough of the other
    const label = (person: string) => offered.find((p) => p.value === person)!.label;
    expect(label(three)).toContain(email);
    expect(label(one)).toContain("mobile ending 0002");
    expect(label(two)).not.toMatch(/@|mobile/);
    for (const [person, amount] of [
      [one, "10"],
      [two, "20"],
    ] as const)
      // prettier-ignore
      expect(await add(a, "to_person", { person, amount, money: bank, what: `Lent ${amount}` })).toBe("ok");
    expect(await add(a, "deposit_paid", { who: "Huda Example", what: "From a shop", amount: "5", money: bank })).toBe("ok"); // prettier-ignore
    const of = await Promise.all(["Lent 10", "Lent 20", "From a shop"].map(async (w) => (await open(a, w)).partyId));
    expect(new Set(of).size).toBe(3);
    const kinds = await db()
      .select()
      .from(bookParty)
      .where(inArray(bookParty.id, of as string[]));
    expect(kinds.map((k) => [k.kind, k.staffId]).sort()).toEqual([["outside", null], ["staff", one], ["staff", two]].sort()); // prettier-ignore
  });
});

describe("an adjustment entry", () => {
  const adjust = async (rows: [string, string, string][], over: Record<string, string> = {}) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ date: TODAY, note: "Per the outside accountant", ...over })) f.set(k, v);
    rows.forEach(([place, to, from], i) => {
      f.set(`row.${i}.place`, place);
      f.set(`row.${i}.to`, to);
      f.set(`row.${i}.from`, from);
    });
    const r = await addAdjustmentAction(a.id, undefined, f);
    return r.ok ? "ok" : r.error.code;
  };
  it("is the super admin's, and lowers an open item by no more than is open", async () => {
    const held = (await open(a, "Shop deposit")).item;
    const keep = (sum: string): [string, string, string][] => [
      [held, sum, ""],
      [a.account.others, "", sum],
    ];
    for (const role of ["accountant", "institution_admin"] as const) {
      as(role, a.id);
      expect(await adjust(keep("750"))).toBe("out_of_scope");
    }
    as("super_admin");
    expect(await adjust(keep("750.01"))).toBe("books_item_passed");
    expect(await adjust(keep("750"), { note: "" })).toBe("invalid");
    expect(await adjust(keep("750"))).toBe("ok");
    expect(await last(a)).toMatchObject({ kind: "adjustment", lines: { deposits_held: 750, others: -750 } });
    expect(await adjust([[b.account.cash, "1", ""], [a.account.cash, "", "1"]])).toBe("not_offered"); // prettier-ignore
    expect(await adjust([[a.account.bills, "1", ""], [a.account.cash, "", "1"]])).toBe("not_offered"); // prettier-ignore
  });
});

describe("the other institution", () => {
  it("paid for it: both books say so; the transfer back waits in the payer's To check", async () => {
    const fields = { category: theirCleaning, what: "Cleaning items", purchasedFrom: "Example Cleaning Shop", beforeVat: "1,000", vat: "50", money: bank }; // prettier-ignore
    expect(await add(a, "paid_for_other", fields)).toBe("ok");
    expect((await last(a)).lines).toEqual({ other_owes: 1050, "Example Bank": -1050 });
    expect(await last(b)).toMatchObject({
      kind: "paid_by_other",
      late: false,
      lines: { "Cleaning Items": 1000, vat_reclaim: 50, owe_other: -1050 },
    });
    const pair = [(await rows(a)).at(-1)!, (await rows(b)).at(-1)!];
    expect(pair[0].pairId).toBe(pair[1].pairId);
    expect(pair.map((e) => e.id)).toContain(pair[0].pairId); // one of the two, by key (DR-58)

    // they settle part of it, from their cash
    as("accountant", b.id);
    const back = { money: b.account.cash, to: a.id };
    expect(await add(b, "transfer", { ...back, amount: "1,050.01" })).toBe("more_than_open");
    expect(await add(b, "transfer", { ...back, amount: "1,000" })).toBe("ok");
    expect((await last(b)).lines).toEqual({ owe_other: 1000, cash: -1000 });
    expect(await last(a)).toMatchObject({ kind: "transfer_in", lines: { other_owes: -1000, to_check: 1000 } });
    expect([await balance(a, "other_owes"), await balance(b, "owe_other")]).toEqual([50, -50]);

    // and this school's accountant picks the account it reached
    as("accountant", a.id);
    const waiting = await open(a, "Transfer from the other institution");
    expect(await add(a, "transfer", { money: waiting.item, to: bank, amount: "1,000" })).toBe("ok");
    expect((await last(a)).lines).toEqual({ to_check: -1000, "Example Bank": 1000 });
  });
});

describe("entered by the other institution (DR-80)", () => {
  const seen = async (of: TestBooks) => (await enteredByOther(db(), of.id)).map((e) => [e.kind, e.what, e.fils]);
  it("waits on their dashboard until somebody there looks, and the look changes no figure", async () => {
    // from the test above: each entered one thing in the other's books
    expect(await seen(b)).toEqual([["paid_by_other", "Cleaning items", 1050_00]]);
    expect(await seen(a)).toEqual([["transfer_in", "Transfer from the other institution", 1000_00]]);
    const [theirs] = await enteredByOther(db(), b.id);
    const month = TODAY.slice(0, 7);
    as("accountant", a.id); // not theirs to look at
    await lookAtEntryAction(b.id, theirs.id, month);
    await lookAtEntryAction(a.id, theirs.id, month); // nor under another school's name
    expect(await seen(b)).toHaveLength(1);
    as("accountant", b.id);
    const before = await balance(b, "owe_other");
    await lookAtEntryAction(b.id, theirs.id, month);
    expect(nav.to).toBe(`/accounts/entries?institution=${b.id}&month=${month}`);
    await lookAtEntryAction(b.id, theirs.id, month); // twice is once
    expect(await seen(b)).toEqual([]);
    expect(await balance(b, "owe_other")).toBe(before);
    const looks = await db().select().from(bookEntryCheck).where(eq(bookEntryCheck.entryId, theirs.id));
    expect(looks.map((l) => l.checkedBy)).toEqual([SUPER]);
  });

  it("is refused when that month is closed in their books", async () => {
    const day = ago(38);
    await closeMonthOf(b, day.slice(0, 7));
    const fields = { category: theirCleaning, what: "Late mop", beforeVat: "10", money: bank };
    const before = [(await rows(a)).length, (await rows(b)).length];
    expect(await add(a, "paid_for_other", { ...fields, date: day })).toBe("other_month_closed");
    expect([(await rows(a)).length, (await rows(b)).length]).toEqual(before);
  });
});

describe("a closed day", () => {
  it("refuses cash and the bank, and offers the day's cash difference for a purchase found later", async () => {
    const day = ago(3);
    await close(a, day, -84_00); // 84.00 short
    const water = { category: await account(a, "Refreshments"), what: "Drinking water", beforeVat: "84" };
    expect(await add(a, "expense", { ...water, money: a.account.cash, date: day })).toBe("day_closed");
    expect(await add(a, "expense", { ...water, what: "Bank water", money: bank, date: day })).toBe("day_closed"); // prettier-ignore

    const cash = await balance(a, "cash");
    const short = (await formChoices(db(), a.id)).money.find((m) => m.left === 84_00)!;
    expect(short.label).toBe(`Cash difference, ${day}`);
    expect(await add(a, "expense", { ...water, money: short.value })).toBe("ok");
    expect((await last(a)).lines).toEqual({ Refreshments: 84, cash_over_short: -84 });
    expect([await balance(a, "cash"), await balance(a, "cash_over_short")]).toEqual([cash, 0]);
    expect(await add(a, "expense", { ...water, money: short.value })).toBe("not_offered");
  });

  it("keeps the payment date and the bill date of an expense, in both institutions' books", async () => {
    const fields = { category: printer, what: "Two dates", beforeVat: "100", money: bank, invoiceDate: ago(6) };
    expect(await add(a, "expense", fields)).toBe("ok");
    expect((await rows(a)).at(-1)).toMatchObject({ entryDate: TODAY, invoiceDate: ago(6), invoiceCountsOn: ago(6) });
    // the bill's own date stands on the day's list (design §5.6)
    const list = await transactions(db(), { id: a.id, name: "A", goLive: ago(60), yearMonth: 4 }, TODAY);
    expect(list.at(-1)!.more).toContain(`Bill ${formatDate(ago(6))}`);
    // several bills paid at once name each one's date, and so does a person repaid for one
    const day = async () => (await transactions(db(), { id: a.id, name: "A", goLive: ago(60), yearMonth: 4 }, TODAY)).at(-1)!.more; // prettier-ignore
    const late = { who: "Example Two Dates", category: printer, beforeVat: "10", date: "" };
    expect(await add(a, "bill", { ...late, what: "First of two", invoiceDate: ago(8) })).toBe("ok");
    expect(await add(a, "bill", { ...late, what: "Second of two", invoiceDate: ago(7) })).toBe("ok");
    const [one, two] = [await open(a, "First of two"), await open(a, "Second of two")];
    const both = { party: one.partyId!, [`item.${one.item}`]: "on", [`item.${two.item}`]: "on", money: bank };
    expect(await add(a, "pay_bill", { ...both, amount: "20" })).toBe("ok");
    expect(await day()).toContain(`Bill ${formatDate(ago(8))}, Bill ${formatDate(ago(7))}`);
    const person = (await formChoices(db(), a.id)).money.find((m) => m.label.includes("Khalid"))!.value;
    const own = { category: printer, what: "Own money bill", beforeVat: "10", money: person, invoiceDate: ago(9) };
    expect(await add(a, "expense", own)).toBe("ok");
    const owed = await open(a, "Own money bill");
    expect(await add(a, "repay_person", { party: owed.partyId!, money: bank, amount: "10" })).toBe("ok");
    expect(await day()).toContain(`Bill ${formatDate(ago(9))}`);
    expect(await add(a, "expense", { ...fields, invoiceDate: ago(-1) })).toBe("after_today");
    expect(await add(a, "paid_for_other", { ...fields, category: theirCleaning })).toBe("ok");
    expect((await rows(a)).at(-1)).toMatchObject({ entryDate: TODAY, invoiceDate: ago(6) });
    expect((await rows(b)).at(-1)).toMatchObject({ kind: "paid_by_other", entryDate: TODAY, invoiceDate: ago(6) });
  });

  it("refuses a date after today or before the books started", async () => {
    const fields = { money: bank, to: a.account.cash, amount: "1" };
    expect(await add(a, "transfer", { ...fields, date: ago(-1) })).toBe("after_today");
    expect(await add(a, "transfer", { ...fields, date: ago(41) })).toBe("books_before_go_live");
  });
});

describe("VAT with the government (E5 to E7)", () => {
  /** The month so many before this one, as "2026-12". */
  const back = (n: number) =>
    new Date(Date.UTC(Number(TODAY.slice(0, 4)), Number(TODAY.slice(5, 7)) - 1 - n, 1)).toISOString().slice(0, 7);
  // six months, the first five closed. Each has 50.00 of VAT owed and 20.00 to reclaim, the fifth 100.00 to reclaim
  const months = [5, 4, 3, 2, 1, 0].map(back);
  let c: TestBooks;
  beforeAll(async () => {
    c = await testBooks("ADDV", `${months[0]}-01`);
    made.push(c.id);
    await withActor(SUPER, "test", async (tx) => {
      const head = (month: string) => ({ institutionId: c.id, entryDate: `${month}-01`, what: "Example", note: "Example", createdBy: SUPER }); // prettier-ignore
      await postEntry(tx, { ...head(months[0]!), kind: "opening" }, [
        { at: { key: "vat_owed" }, fils: -19_00 },
        { at: { key: "opening" }, fils: 19_00 },
      ]);
      for (const [i, month] of months.entries()) {
        const reclaim = i === 4 ? 100_00 : 20_00;
        await postEntry(tx, { ...head(month), kind: "adjustment" }, [
          { at: { key: "others" }, fils: -1000_00 },
          { at: { key: "vat_owed" }, fils: -50_00 },
          { at: { key: "bank_charges" }, fils: 400_00 },
          { at: { key: "vat_reclaim" }, fils: reclaim },
          { at: { key: "cash" }, fils: 650_00 - reclaim },
        ]);
      }
    });
    for (const month of months.slice(0, 5)) await closeMonthOf(c, month);
  });
  beforeEach(() => void as("accountant", c.id));
  const settle = (form: "vat_paid" | "vat_refunded", amount: string, ...of: string[]) =>
    add(c, form, { amount, money: c.account.cash, ...Object.fromEntries(of.map((m) => [`month.${m}`, "on"])) });
  const reverseLast = async () => {
    const input = { institutionId: c.id, entryId: (await rows(c)).at(-1)!.id, reason: "Example" };
    expect(await reverseEntry(SUPER, input, TODAY, false)).toEqual({ ok: true });
  };
  const offered = async () => (await formChoices(db(), c.id)).vat.months.map((m) => m.month);

  it("offers the closed months not settled yet, the first with what the books opened with", async () => {
    expect((await formChoices(db(), c.id)).vat).toEqual({
      months: months.slice(0, 5).map((month, i) => ({ month, owed: i ? 50_00 : 69_00, reclaim: i === 4 ? 100_00 : 20_00 })), // prettier-ignore
      open: months[5],
    });
  });

  it("one month, as the books say: no difference, and nothing is left owed for it", async () => {
    expect(await settle("vat_paid", "49.00", months[0]!)).toBe("ok");
    expect(await last(c)).toMatchObject({ kind: "vat_paid", lines: { vat_owed: 69, vat_reclaim: -20, cash: -49 } });
    expect(await offered()).toEqual(months.slice(1, 5));
    expect([await balance(c, "vat_owed"), await balance(c, "vat_reclaim")]).toEqual([-250, 180]);
  });

  it("a quarter, for more than the books say: the gap is the VAT difference", async () => {
    expect(await settle("vat_paid", "95", ...months.slice(1, 4))).toBe("ok");
    expect((await last(c)).lines).toEqual({ vat_owed: 150, vat_reclaim: -60, vat_difference: 5, cash: -95 });
    expect(await offered()).toEqual([months[4]]);
  });

  it("refuses a month settled already, one still open, and none at all", async () => {
    const before = (await rows(c)).length;
    expect(await settle("vat_paid", "1", months[1]!)).toBe("not_offered");
    expect(await settle("vat_paid", "1", months[4]!, months[1]!)).toBe("not_offered");
    expect(await settle("vat_paid", "1", months[5]!)).toBe("not_offered");
    expect(await settle("vat_paid", "1")).toBe("invalid");
    expect(await rows(c)).toHaveLength(before);
  });

  it("four months at once, once the quarter is taken back; only the open month is left owed", async () => {
    await reverseLast();
    expect(await offered()).toEqual(months.slice(1, 5));
    expect(await settle("vat_paid", "35", ...months.slice(1, 5))).toBe("ok");
    expect((await last(c)).lines).toEqual({ vat_owed: 200, vat_reclaim: -160, vat_difference: -5, cash: -35 });
    expect([await balance(c, "vat_owed"), await balance(c, "vat_reclaim")]).toEqual([-50, 20]);
    expect(await offered()).toEqual([]);
  });

  it("a refund for a month with more to reclaim than owed", async () => {
    await reverseLast();
    expect(await settle("vat_refunded", "52", months[4]!)).toBe("ok");
    expect((await last(c)).lines).toEqual({ cash: 52, vat_owed: 50, vat_reclaim: -100, vat_difference: -2 });
    expect(await offered()).toEqual(months.slice(1, 4));
  });
});

describe("who may, and what a crafted form gets", () => {
  const fields = () => ({ money: bank, to: a.account.cash, amount: "1" });
  it("is the institution's own accountant and admins", async () => {
    as("accountant", b.id);
    expect(await add(a, "transfer", fields())).toBe("out_of_scope");
    as("admission_officer", a.id);
    expect(await add(a, "transfer", fields())).toBe("out_of_scope");
    as("institution_admin", a.id);
    expect(await add(a, "transfer", fields())).toBe("ok");
  });

  it("takes only what is offered: no other account, no other school's account, no unknown person", async () => {
    const before = (await rows(a)).length;
    expect(await add(a, "transfer", { ...fields(), money: a.account.vat_owed })).toBe("not_offered");
    expect(await add(a, "transfer", { ...fields(), to: b.account.cash })).toBe("not_offered");
    expect(await add(a, "expense", { category: a.account.vat_owed, what: "x", money: bank, beforeVat: "1" })).toBe("not_offered"); // prettier-ignore
    expect(await add(a, "to_person", { person: crypto.randomUUID(), amount: "1", money: bank, what: "x" })).toBe("not_offered"); // prettier-ignore
    expect(await rows(a)).toHaveLength(before);
  });
});

describe("the bill photo", () => {
  it("is kept as one PDF, opens for whoever keeps these books, and for nobody else", async () => {
    const jpg = await sharp({ create: { width: 40, height: 40, channels: 3, background: "white" } }).jpeg().toBuffer(); // prettier-ignore
    const staged = await stagePart(jpg);
    if (!staged.ok) throw new Error(staged.message);
    const fields = { category: printer, what: "With a photo", money: bank, beforeVat: "1", "doc.bill": staged.token };
    expect(await add(a, "expense", fields)).toBe("ok");
    const entry = (await rows(a)).find((r) => r.what === "With a photo")!;
    expect(entry.billPath).toMatch(new RegExp(`^books/${a.id}/[0-9a-f-]{36}\\.pdf$`));
    expect(await add(a, "expense", fields)).toBe("photo_gone"); // a staged file is used once

    const status = async (id: string) =>
      (await GET(new Request("http://localhost/"), { params: Promise.resolve({ id }) })).status;
    expect(await status(entry.id)).toBe(307);
    const without = (await rows(a)).find((r) => !r.billPath)!;
    expect(await status(without.id)).toBe(404);
    as("accountant", b.id);
    expect(await status(entry.id)).toBe(404);
    as("admission_officer", a.id);
    expect(await status(entry.id)).toBe(404);
  });
});
