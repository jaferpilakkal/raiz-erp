import "./setup";
import { and, desc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { nextDay } from "@/lib/books/dates";
import type { FormKind } from "@/lib/books/forms";
import { periodOf, type By, type Calendar } from "@/lib/books/period";
import { includingVat } from "@/lib/books/reports";
import { move, type Place } from "@/lib/books/rules";
import { shown, type Cols, type Sheet } from "@/lib/books/sheet";
import { formChoices } from "@/lib/db/books/add";
import { feesDue } from "@/lib/db/books/fees-due";
import { owedItems } from "@/lib/db/books/owed";
import { resultSums } from "@/lib/db/books/reports";
import type { Started } from "@/lib/db/books/scope";
import { balances, sheet, transactions } from "@/lib/db/books/sheet";
import { pendingOf } from "@/lib/db/books/waiting";
import { db } from "@/lib/db/client";
import { collectionList } from "@/lib/db/collection";
import { bookAccount, bookEntry, bookSetAside, enrolment, payment, student } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { yearsOf } from "@/lib/db/years";
import { entryInput } from "@/lib/validators/books";
import { collectInput } from "@/lib/validators/collection";
import { chooseAccount } from "@/lib/workflows/books/day";
import { addEntry } from "@/lib/workflows/books/entries";
import { postEntry } from "@/lib/workflows/books/post";
import { reverseEntry } from "@/lib/workflows/books/reverse";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { cancelReceipt } from "@/lib/workflows/collection/money";
import { ADMIN, cleanBooks, closeMonthOf, pupil, SUPER, testBooks, type TestBooks } from "./books";
import { DAY, fictionalMonth, GO_LIVE } from "./fictional-month";

// The sheets (design README §1, §3): the fictional month through the real workflows, then one entry of every kind it lacks.
let school: TestBooks;
let other: TestBooks;
let bank: string;
let one: Started;
let theirs: Started;
let calendar: Calendar;
const days: string[] = [];
for (let d = GO_LIVE; d <= DAY; d = nextDay(d)) days.push(d);
const LAST_CLOSED = "2027-10-12";

const of = (by: By, on?: string, who = one) => sheet(db(), who, periodOf(by, on, calendar));
const list = (day: string) => transactions(db(), one, day);
const sum = (c: Cols) => c[0] + c[1] + c[2];
const plus = (a: Cols, b: Cols) => a.map((x, i) => x + b[i]!) as Cols;
const aed = (c: Cols) => c.map((x) => x / 100);
const addUp = (all: Sheet[], row: keyof Sheet["rows"]) => all.reduce((t, s) => plus(t, s.rows[row]), [0, 0, 0] as Cols);
const facts = async (day: string, type: string) => (await list(day)).filter((t) => t.type === type);

beforeAll(async () => {
  [school, other] = [await testBooks("SHT", null), await testBooks("SHO", null)];
  ({ bank } = await fictionalMonth(ADMIN, school.id, other.id));
  const started = (id: string, name: string): Started => ({ id, name, goLive: GO_LIVE, yearMonth: 4 });
  [one, theirs] = [started(school.id, "Example"), started(other.id, "Example Two")];
  calendar = { today: DAY, goLive: GO_LIVE, yearMonth: 4, years: await yearsOf([school.id]) };
}, 180_000);
afterAll(() => cleanBooks([school.id, other.id]));

describe("the fictional month", () => {
  it("opens with the opening list, which is not a movement", async () => {
    const s = await of("day", GO_LIVE);
    expect(aed(s.opening)).toEqual([2_000, 150_000, 0]);
    // August's salaries, which the opening list holds as owed, are Salary on the day they are paid
    expect(aed(s.rows.expenses)).toEqual([0, -58_000, 0]);
  });

  it("closes each day where the next one opens, with nothing unexplained", async () => {
    const all = await Promise.all(days.map((d) => of("day", d)));
    all.slice(1).forEach((s, i) => expect(s.opening).toEqual(all[i]!.closing));
    expect(all.map((s) => s.difference)).toEqual(days.map(() => 0));
    expect(all.every((s) => sum(s.rows.transfers) === 0)).toBe(true);
    expect(all.map((s) => s.closed)).toEqual(days.map((d) => d <= LAST_CLOSED));
  });

  it("a month whose days are all closed stays open until its month close is done", async () => {
    const sept = await of("month", "2027-09");
    expect([sept.closed, sept.parts.every((p) => p.closed)]).toEqual([false, true]);
    expect((await of("year")).parts.map((p) => p.closed)).toEqual([false, false]);
  });

  it("puts a payout's charges under Expenses where the money waited, and the rest under Transfers", async () => {
    const s = await of("day", "2027-09-20");
    expect(aed(s.rows.expenses)).toEqual([0, 0, -472.5]);
    expect(aed(s.rows.transfers)).toEqual([0, 31_027.5, -31_027.5]);
  });

  it("says what the closing balance is made of", async () => {
    const b = await balances(db(), school.id, DAY);
    const read = (of: typeof b.cash) => of.filter((x) => x.fils).map((x) => [x.label, x.fils / 100]);
    expect(read(b.cash)).toEqual([["Cash in hand", 15_913], ["Cash advance (Khalid Example)", 500]]); // prettier-ignore
    expect(read(b.bank)).toEqual([["Available", 200_689.5]]);
    expect(read(b.pending)).toEqual([["Nomod", 10_500], ["POS", 6_825], ["Cheques", 2_100], ["Unmatched", -315]]); // prettier-ignore
  });

  it("names each transaction", async () => {
    const huda = (await facts(DAY, "Fee payment"))[0]!;
    expect(huda).toMatchObject({ particulars: "Huda Example", more: "Grade 7", mode: "Cash", income: 126000 });
    const [receipt] = await db().select({ no: payment.receiptNo }).from(payment).innerJoin(enrolment, eq(enrolment.id, payment.enrolmentId)).innerJoin(student, eq(student.id, enrolment.studentId)).where(and(eq(student.fullName, "Huda Example"), eq(payment.institutionId, school.id))); // prettier-ignore
    expect(huda.reference).toBe(receipt!.no);
    expect(await facts(DAY, "Expense")).toMatchObject([{ reference: "", particulars: "Example Office Supplies", more: "Printer toner", mode: "Bank", income: null, expenses: 101000, other: null, transfers: null }]); // prettier-ignore
    expect(await facts("2027-09-20", "Settlement")).toMatchObject([{ reference: "4 payments", particulars: "POS", mode: "Pending to bank", expenses: 47250, transfers: 3102750 }]); // prettier-ignore
    expect(await facts("2027-09-25", "Transfer")).toMatchObject([{ particulars: "Cash in hand to Example Bank", mode: "Cash to bank", transfers: 3800000 }]); // prettier-ignore
    expect(await facts("2027-09-15", "Bill payment")).toMatchObject([{ particulars: "Example Bus Company", mode: "Bank", expenses: 315000 }]); // prettier-ignore
    expect(await facts("2027-10-09", "Money given to a person")).toMatchObject([{ particulars: "Khalid Example", more: "Personal use, company card", mode: "Bank to cash advance", transfers: 50000, other: null }]); // prettier-ignore
    expect(await facts("2027-09-10", "Salary advance")).toMatchObject([{ particulars: "Ahmed Example", mode: "Cash", other: -100000 }]); // prettier-ignore
    expect(await facts("2027-10-04", "Fee payment")).toEqual(expect.arrayContaining([expect.objectContaining({ particulars: "Layla Example", mode: "Bank transfer" })])); // prettier-ignore
    // a bill to pay later and September's salaries moved no money
    expect((await list("2027-09-30")).map((t) => t.type)).toEqual(["Expense"]);
  });
});

/** What the month lacks, each posted today; what came late to a closed day counts today too. */
async function everyKind() {
  const account = async (at: string, key: string) =>
    (await db().select().from(bookAccount).where(eq(bookAccount.institutionId, at))).find(
      (a) => a.key === key || a.name === key,
    )!.id;
  const done = async (r: Promise<{ ok: boolean }>) => expect(await r).toMatchObject({ ok: true });
  const add = (form: FormKind, fields: object, at = school.id) =>
    done(addEntry(SUPER, entryInput.parse({ institutionId: at, form, date: DAY, ...fields }), DAY));
  const last = async () =>
    (await db().select({ id: bookEntry.id }).from(bookEntry).where(eq(bookEntry.institutionId, school.id)).orderBy(desc(bookEntry.createdAt)).limit(1))[0]!.id; // prettier-ignore
  const undo = async (entryId: string) =>
    done(reverseEntry(SUPER, { institutionId: school.id, entryId, reason: "Example" }, DAY, true));
  const [cash, office] = [await account(school.id, "cash"), await account(school.id, "Office Items")];
  const [{ id: box }] = await withActor(
    SUPER,
    "test",
    (tx) =>
    tx.insert(bookAccount).values({ institutionId: school.id, type: "petty_cash", name: "Reception", holder: "Fatima Example" }).returning({ id: bookAccount.id }), // prettier-ignore
  );
  const choices = await formChoices(db(), school.id);
  const open = (key: string, who?: string) => choices.open.find((o) => o.key === key && (!who || o.who === who))!;
  const pays = (o: ReturnType<typeof open>) => ({ party: o.partyId!, item: { [o.item]: "on" } });
  const khalid = choices.people.find((p) => p.name === "Khalid Example")!.value;
  const entryAt = async (day: string, kind: "settle" | "transfer") =>
    (await db().select({ id: bookEntry.id }).from(bookEntry).where(and(eq(bookEntry.institutionId, school.id), eq(bookEntry.entryDate, day), eq(bookEntry.kind, kind))))[0]!.id; // prettier-ignore
  const post = (kind: "bank_charge" | "bank_interest" | "adjustment", from: Place, to: Place, fils: number) =>
    withActor(
      SUPER,
      "test",
      (tx) =>
      postEntry(tx, { institutionId: school.id, kind, entryDate: DAY, what: "Example", note: "Example", createdBy: SUPER }, move(from, to, fils)), // prettier-ignore
    );

  await add("transfer", { money: cash, to: box, amount: "500" });
  await add("expense", { money: box, category: office, what: "Tape", beforeVat: "20", vat: "1" });
  await undo(await last());
  await add("expense", { money: khalid, category: office, what: "Light bulbs", beforeVat: "650" }); // 500 of the school's, 150 of his own
  await add("repay_person", { ...pays(open("owe_people", "Sara Example")), amount: "200", money: cash });
  await add("from_person", { ...pays(open("people_owe", "Ahmed Example")), amount: "100", money: bank });
  await add("receive_owed", { ...pays(open("customers")), amount: "400", money: bank });
  await add("pay_bill", { ...pays(open("bills", "Example Stationers")), amount: "141", money: box });
  await add("from_supplier", { who: "Example Stationers", category: office, beforeVat: "40", vat: "2", money: cash });
  await add("deposit_paid", { who: "Example Landlord", what: "Hall", amount: "300", money: bank });
  await add("deposit_back", { ...pays(open("deposits_paid", "DEWA")), amount: "700", money: bank });
  await add("deposit_taken", { who: "Example Canteen Services", what: "Keys", amount: "50", money: cash });
  await add("deposit_return", { ...pays(open("deposits_held")), amount: "1000", money: bank });
  await closeMonthOf(school, "2027-09");
  await add("vat_paid", { amount: "6000", money: bank, month: { "2027-09": "on" } });
  await undo(await last()); // it was a refund
  await add("vat_refunded", { amount: "40", money: bank, month: { "2027-09": "on" } });
  await post("bank_charge", { account: bank }, { key: "bank_charges" }, 25_00);
  await post("bank_interest", { key: "others" }, { account: bank }, 12_34);
  await post("adjustment", { key: "others" }, { account: office }, 75_00); // no money moves
  await undo(await entryAt("2027-10-12", "settle"));
  await undo(await entryAt("2027-10-08", "settle"));
  await undo(await entryAt("2027-10-13", "transfer"));
  // the other institution pays back a part of what it owes here
  const there = (await formChoices(db(), other.id)).other!;
  await add("transfer", { money: await account(other.id, "cash"), to: there.id, amount: "600" }, other.id);
  // of closed days: a payment recorded late, one whose account is chosen now, receipts cancelled
  const child = await pupil(school.id, "Late Example");
  const fee = (amount: number, receivedOn: string, mode: string) =>
    done(collectPayment(ADMIN, collectInput.parse({ enrolmentId: child, amount, mode, reference: mode === "cash" ? "" : "REF-1", note: mode === "other" ? "Voucher" : "", receivedOn }), DAY)); // prettier-ignore
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${DAY}T08:00:00Z`) });
  await fee(300, "2027-10-05", "cash");
  await fee(200, DAY, "other");
  const { toCheck } = await pendingOf(db(), school.id);
  const chosen = { institutionId: school.id, item: toCheck.find((t) => t.receipt)!.item, account: bank };
  await done(chooseAccount(SUPER, chosen, DAY));
  for (const name of ["Mariam Example", "Noura Example", "Omar Example"]) {
    const [p] = await db().select({ id: payment.id }).from(payment).innerJoin(enrolment, eq(enrolment.id, payment.enrolmentId)).innerJoin(student, eq(student.id, enrolment.studentId)).where(and(eq(student.fullName, name), eq(payment.institutionId, school.id))); // prettier-ignore
    await done(cancelReceipt(ADMIN, { paymentId: p!.id, reason: "Example" }, DAY));
  }
  vi.useRealTimers();
}

describe("with an entry of every kind", () => {
  const closed = days.filter((d) => d <= LAST_CLOSED);
  const read = () => Promise.all(closed.map(async (d) => [await of("day", d), await list(d)]));
  let before: Awaited<ReturnType<typeof read>>;
  let today: Awaited<ReturnType<typeof of>>;
  beforeAll(async () => {
    before = await read();
    await everyKind();
    today = await of("day", DAY);
  }, 120_000);

  it("a closed day reads the same as before, its transactions too", async () => expect(await read()).toEqual(before));

  it("today still adds up, and its transfers come to nothing", () => {
    expect(today.difference).toBe(0);
    expect(sum(today.rows.transfers)).toBe(0);
  });

  it("each period is its days added up, in each row and column, and so are its summary and its profit and loss", async () => {
    const daily = await Promise.all(days.map((d) => of("day", d)));
    for (const by of ["month", "quarter", "term", "year"] as const) {
      const s = await of(by, undefined);
      const own = daily.filter((_, i) => days[i]! >= periodOf(by, undefined, calendar).from);
      for (const row of ["income", "expenses", "other", "transfers"] as const)
        expect(s.rows[row]).toEqual(addUp(own, row));
      expect([s.opening, s.closing, s.difference, s.closed]).toEqual([own[0]!.opening, today.closing, 0, false]);
      expect(s.parts.at(-1)).toMatchObject({ closing: sum(s.closing), closed: false });
      const counted = includingVat(await resultSums(db(), [one], { ...periodOf(by, undefined, calendar), basis: "payment" })); // prettier-ignore
      const come = (type: string) => counted.filter((c) => c.type === type).reduce((t, c) => t + c.fils, 0);
      expect(sum(s.rows.income)).toBe(0 - come("income"));
      expect(sum(s.rows.expenses)).toBe(0 - come("expense"));
      expect(s.result!.rows.at(-1)!.fils.at(-1)).toBe(sum(s.rows.income) + sum(s.rows.expenses)); // prettier-ignore
    }
    const sept = await of("month", "2027-09");
    expect(sept.closed).toBe(true);
    expect(sept.parts.map((p) => p.closed)).toEqual(sept.parts.map(() => true));
    expect((await of("year")).parts.map((p) => p.closed)).toEqual([true, false]);
    expect((await of("day")).result).toBeNull();
  });

  it("the payment modes and the transactions come to the sheet's own rows", async () => {
    for (const by of ["day", "month", "year"] as const) {
      const s = await of(by);
      expect(s.modes.map((m) => m.mode)).toEqual(["Cash", "POS", "Nomod", "Bank transfer", "Cheque", "Other"]);
      expect(s.modes.reduce((t, m) => t + m.fils, 0)).toBe(sum(s.rows.income));
    }
    expect(await facts(DAY, "VAT refund received")).toMatchObject([{ income: 40_00, expenses: null, other: null }]);
    for (const d of days) {
      const [s, all] = [await of("day", d), await list(d)];
      const totals = shown(all).totals;
      expect([totals.income, 0 - totals.expenses, totals.other]).toEqual([sum(s.rows.income), sum(s.rows.expenses), sum(s.rows.other)]); // prettier-ignore
    }
  });

  it("what it closes with is what its accounts and people hold", async () => {
    const b = await balances(db(), school.id, DAY);
    const held = (of: typeof b.cash) => of.reduce((t, x) => t + x.fils, 0);
    expect([held(b.cash), held(b.bank), held(b.pending)]).toEqual(today.closing);
    expect(b.cash.map((x) => x.label)).toContain("Petty cash box (Fatima Example)");
    expect(b.cash.map((x) => x.label)).not.toContain("Cash advance (Khalid Example)"); // all spent
    expect((await balances(db(), school.id, "2027-10-08")).cash.filter((x) => x.fils)).toHaveLength(1);
  });

  it("an entry that moved no money and counted nothing is not listed; a reversal says of what", async () => {
    const all = await list(DAY);
    expect(all.every((t) => [t.income, t.expenses, t.other, t.transfers].some(Boolean))).toBe(true);
    const back = all.filter((t) => t.type === "Reversal");
    expect(back.map((t) => t.more)).toEqual(["Expense", "VAT paid", "Settlement", "Settlement", "Transfer"]);
    expect(back.at(-1)).toMatchObject({ mode: "Bank to cash", transfers: 2000000 });
    expect(all.find((t) => t.particulars === "Khalid Example")).toMatchObject({
      mode: "Cash advance",
      expenses: 50000,
    });
  });

  it("money set aside splits a balance and moves no total", async () => {
    await withActor(SUPER, "test", (tx) =>
      tx.insert(bookSetAside).values([
        { institutionId: school.id, accountId: school.account.cash!, amountFils: 400_00, fromDay: DAY, note: "Trip", createdBy: SUPER }, // prettier-ignore
        { institutionId: school.id, accountId: bank, amountFils: 2_000_00, fromDay: DAY, note: "Cheque book", createdBy: SUPER }, // prettier-ignore
      ]),
    );
    const b = await balances(db(), school.id, DAY);
    expect(b.cash[1]).toEqual({ label: "Reserved cash", fils: 400_00, setAside: { account: school.account.cash, kind: "reserved", note: "Trip" } }); // prettier-ignore
    expect(b.bank[1]).toEqual({
      label: "On hold",
      fils: 2_000_00,
      setAside: { account: bank, kind: "hold", note: "Cheque book" },
    });
    expect(b.cash.reduce((t, x) => t + x.fils, 0)).toBe(today.closing[0]);
    expect((await balances(db(), school.id, LAST_CLOSED)).cash[1]!.fils).toBe(0); // not before its day
    expect(await of("day", DAY)).toEqual(today);
  });

  it("the other institution's entries never show", async () => {
    const s = await of("day", "2027-10-11", theirs); // a cost of theirs paid here
    expect(
      Object.values(s.rows)
        .flat()
        .every((x) => x === 0),
    ).toBe(true);
    const ids = new Set((await list(DAY)).map((t) => t.id));
    const own = await db().select({ id: bookEntry.id }).from(bookEntry).where(eq(bookEntry.institutionId, other.id));
    expect(own.some((e) => ids.has(e.id))).toBe(false);
    expect((await owedItems(db(), school.id, "owed_to")).length).toBeGreaterThan(0);
  });
});

describe("fees due", () => {
  it("is what Fee collection's Pending list says, term by term, and Total less Collected", async () => {
    const [year] = (await yearsOf([school.id])).filter((y) => y.startDate <= DAY && y.endDate >= DAY);
    const due = await feesDue(ADMIN, school.id, year!.id, DAY);
    expect(due).toMatchObject({ year: "2027–2028", due: ["2027-04-01", "2027-09-01", "2028-01-01"] });
    for (const term of [1, 2] as const) {
      const pending = await collectionList(ADMIN, { yearIds: [year!.id], payment: "pending", term }, DAY);
      const owed = pending.rows.reduce((t, r) => t + r.terms[term - 1]!.total - r.terms[term - 1]!.paid, 0);
      const billed = due.types.reduce((t, x) => t + x.terms[term - 1]!, 0);
      expect(billed - due.collected[term - 1]!).toBe(owed);
    }
    // an earlier day: what had been paid by then
    const first = await feesDue(ADMIN, school.id, year!.id, "2027-09-03");
    expect(first.collected.reduce((t, x) => t + x, 0)).toBe(8400);
  });
});

it("a year's sheet of some ten thousand entries takes less than 300 ms", async () => {
  const big = await testBooks("SHB", "2027-04-01");
  try {
    await withActor(SUPER, "test", async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`); // the books' guards have their own tests
      await tx.execute(sql`with made as (
          insert into book_entry (institution_id, kind, entry_date, what, created_by)
          select ${big.id}, 'expense', date '2027-04-01' + n % 190, 'Example', ${SUPER} from generate_series(1, 10000) n returning id)
        insert into book_line (entry_id, institution_id, account_id, amount_fils)
        select id, ${big.id}::uuid, x.account::uuid, x.fils from made, (values (${big.account.card_fees!}, 100), (${big.account.cash!}, -100)) x(account, fils)`); // prettier-ignore
    });
    await db().execute(sql`analyze book_entry, book_line`);
    const who: Started = { id: big.id, name: "Example", goLive: "2027-04-01", yearMonth: 4 };
    const year = periodOf("year", undefined, { ...calendar, goLive: "2027-04-01" });
    let took = Infinity; // the best of a few: what the query takes, not what else the machine was doing
    for (let n = 0; n < 4; n++) {
      const at = performance.now();
      expect(aed((await sheet(db(), who, year)).rows.expenses)).toEqual([-10_000, 0, 0]);
      took = Math.min(took, performance.now() - at);
    }
    expect(took).toBeLessThan(300);
  } finally {
    await cleanBooks([big.id]);
  }
}, 60_000);
