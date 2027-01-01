import "./setup";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, type Tx } from "@/lib/db/client";
import {
  bookAccount,
  bookEntry,
  bookEntryCheck,
  bookItem,
  bookLine,
  bookParty,
  books,
  bookSetAside,
  dayClose,
  dayCount,
  institution,
  monthClose,
  payment,
  refund,
  vatSettledMonth,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { cleanBooks, close, closeMonthOf, SUPER, testBooks, type TestBooks } from "./books";
import { YEAR } from "./forms";

// M17 task 1: the rules the database keeps whatever the code above it does (plan M17, decision 2).
const GO_LIVE = "2027-09-01";
let a: TestBooks;
let b: TestBooks;
let none: TestBooks; // its books are not started
let bank: string;
let petty: string;

const refused = async (write: Promise<unknown>) => {
  try {
    await write;
    return "";
  } catch (e) {
    return (e as { cause?: { message?: string } }).cause?.message ?? (e as Error).message;
  }
};
type Line = { accountId: string; amountFils: number; itemId?: string };
const line = (accountId: string, amountFils: number, itemId?: string): Line => ({ accountId, amountFils, itemId });
const write = async (
  tx: Tx,
  inst: TestBooks,
  entryDate: string,
  lines: Line[],
  over: Partial<typeof bookEntry.$inferInsert> = {},
) => {
  const [{ id }] = await tx
    .insert(bookEntry)
    .values({ institutionId: inst.id, kind: "transfer", entryDate, what: "Example", createdBy: SUPER, ...over })
    .returning({ id: bookEntry.id });
  if (lines.length) await tx.insert(bookLine).values(lines.map((l) => ({ ...l, entryId: id, institutionId: inst.id })));
  return id;
};
const post = (...args: [TestBooks, string, Line[], Partial<typeof bookEntry.$inferInsert>?]) =>
  withActor(SUPER, "test", (tx) => write(tx, ...args));
const item = async (inst: TestBooks, key: string, side: 1 | -1, what = "Example item") =>
  (
    await withActor(SUPER, "test", (tx) =>
      tx
        .insert(bookItem)
        .values({ institutionId: inst.id, accountId: inst.account[key], side, what, openedOn: GO_LIVE })
        .returning({ id: bookItem.id }),
    )
  )[0].id;
const putDay = (tx: Tx, day: string) =>
  tx
    .insert(dayClose)
    .values({ institutionId: a.id, day, closedBy: SUPER, closedAt: new Date(`${day}T20:00:00+04:00`) });

beforeAll(async () => {
  [a, b, none] = [await testBooks("BKA", GO_LIVE), await testBooks("BKB", GO_LIVE), await testBooks("BKN", null)];
  [{ id: bank }, { id: petty }] = await withActor(SUPER, "test", (tx) =>
    tx
      .insert(bookAccount)
      .values([
        { institutionId: a.id, type: "bank", name: "Example Bank" },
        { institutionId: a.id, type: "petty_cash", name: "Petty cash, Kavya Example", holder: "Kavya Example" },
      ])
      .returning({ id: bookAccount.id }),
  );
});
afterAll(() => cleanBooks([a.id, b.id, none.id]));

describe("the accounts list", () => {
  it("every institution has the accounts Raiz posts to, the older ones too", async () => {
    const without = await db()
      .select({ id: institution.id })
      .from(institution)
      .leftJoin(bookAccount, and(eq(bookAccount.institutionId, institution.id), eq(bookAccount.key, "cash")))
      .where(isNull(bookAccount.id));
    expect(without).toEqual([]);
    expect(Object.keys(a.account)).toHaveLength(26);
  });
  it("carry the words accounting software has, in every institution (ADR-066)", async () => {
    const old = [
      "Card waiting", "Nomod waiting", "Cheques waiting", "To check", "Owed by customers", "Owed by people",
      "Owed by the other institution", "Paid in advance", "VAT to reclaim", "Bills owed", "Owed to people",
      "Owed to the other institution", "VAT owed", "Salaries to pay", "Opening balances", "Card and Nomod fees",
    ]; // prettier-ignore
    expect(await db().$count(bookAccount, inArray(bookAccount.name, old))).toBe(0);
    const names = await db().select().from(bookAccount).where(eq(bookAccount.institutionId, a.id));
    const of = Object.fromEntries(names.filter((n) => n.key).map((n) => [n.key, n.name]));
    expect(of).toMatchObject({ card_waiting: "POS", to_check: "Unmatched", salaries_to_pay: "Salaries payable" });
    expect(of.card_fees).toBe("POS & Nomod charges");
  });
  it("what an account is never changes, its name may", async () => {
    const set = (v: Partial<typeof bookAccount.$inferInsert>) =>
      withActor(SUPER, "test", (tx) => tx.update(bookAccount).set(v).where(eq(bookAccount.id, a.account.others)));
    expect(await refused(set({ type: "expense" }))).toBe("books_account_fixed");
    expect(await refused(set({ key: "other" }))).toBe("books_account_fixed");
    expect(await refused(set({ name: "fees" }))).toContain("book_account_name"); // "Fees" is there already
    expect(await refused(set({ name: "Rent" }))).toBe(""); // an expense category's name: unique within its type only
    expect(await refused(set({ name: "Other income" }))).toBe("");
  });
  it("an account is never deleted, so an institution cannot go while it has accounts", async () => {
    const accounts = () => db().$count(bookAccount, eq(bookAccount.institutionId, none.id));
    const before = await accounts();
    const remove = withActor(SUPER, "test", (tx) =>
      tx.delete(bookAccount).where(eq(bookAccount.id, none.account.others)),
    );
    expect(await refused(remove)).toBe("books_account_fixed");
    const whole = withActor(SUPER, "test", (tx) => tx.delete(institution).where(eq(institution.id, none.id)));
    expect(await refused(whole)).toContain("violates foreign key constraint");
    expect(await accounts()).toBe(before);
  });
});

describe("an entry's two sides are equal, checked when the transaction commits", () => {
  it.each<[string, () => Line[]]>([
    ["no lines", () => []],
    ["one line", () => [line(bank, 100)]],
    ["sides that differ by one fils", () => [line(bank, 10000), line(a.account.cash, -9999)]],
  ])("refuses %s", async (_, lines) => {
    const before = await db().$count(bookEntry);
    expect(await refused(post(a, "2027-09-02", lines()))).toBe("books_not_balanced");
    expect(await db().$count(bookEntry)).toBe(before);
  });
  it("accepts equal sides over three lines, and refuses a line of nothing", async () => {
    const lines = [line(bank, 413700), line(a.account.card_fees, 6300), line(a.account.fees, -420000)];
    expect(await refused(post(a, "2027-09-02", lines))).toBe("");
    expect(await refused(post(a, "2027-09-02", [line(bank, 0), line(petty, 0)]))).toContain("book_line_amount");
  });
});

describe("rows never change", () => {
  it("refuses an update, a delete and a truncate of the books, entries, lines and closes", async () => {
    const entryId = await post(a, "2027-09-02", [line(bank, 100), line(petty, -100)]);
    await withActor(SUPER, "test", (tx) =>
      tx.insert(bookEntryCheck).values({ institutionId: a.id, entryId, checkedBy: SUPER }),
    );
    await close(a, "2027-09-01");
    await closeMonthOf(b, "2027-09");
    const run = (q: ReturnType<typeof sql>) => refused(withActor(SUPER, "test", (tx) => tx.execute(q)));
    for (const t of ["books", "book_entry", "book_entry_check", "book_line", "day_close", "month_close"]) {
      const table = sql.identifier(t);
      const kept = `${t} rows are kept: a correction is a new row`;
      expect(await run(sql`update ${table} set institution_id = ${b.id}`)).toBe(kept);
      expect(await run(sql`delete from ${table}`)).toBe(kept);
      expect(await run(sql`truncate ${table} cascade`)).toMatch(/rows are kept/);
    }
    expect(await run(sql`truncate book_item cascade`)).toMatch(/rows are kept/);
  });
  it("adds no line to an entry already saved", async () => {
    const id = await post(a, "2027-09-02", [line(bank, 100), line(petty, -100)]);
    const add = withActor(SUPER, "test", (tx) =>
      tx
        .insert(bookLine)
        .values([line(bank, 5), line(petty, -5)].map((l) => ({ ...l, entryId: id, institutionId: a.id }))),
    );
    expect(await refused(add)).toBe("books_entry_sealed");
  });
  it("lets only the note of an open item change", async () => {
    const id = await item(a, "bills", -1);
    const set = (v: Partial<typeof bookItem.$inferInsert>) =>
      refused(withActor(SUPER, "test", (tx) => tx.update(bookItem).set(v).where(eq(bookItem.id, id))));
    expect(await set({ note: "Invoice asked for" })).toBe("");
    expect(await set({ what: "Something else" })).toBe("books_item_fixed");
    expect(await set({ dueOn: "2027-12-01" })).toBe("books_item_fixed");
    expect(await refused(withActor(SUPER, "test", (tx) => tx.delete(bookItem).where(eq(bookItem.id, id))))).toBe(
      "books_item_fixed",
    );
  });
});

describe("the day an entry may be dated", () => {
  const cash = () => [line(bank, 100), line(a.account.cash, -100)];
  it("refuses books not started and a day before go-live", async () => {
    const own = [line(none.account.card_fees, 100), line(none.account.fees, -100)];
    expect(await refused(post(none, "2027-09-02", own))).toBe("books_not_started");
    expect(await refused(post(a, "2027-08-31", cash()))).toBe("books_before_go_live");
    expect(await refused(post(a, GO_LIVE, [line(a.account.card_fees, 100), line(a.account.fees, -100)]))).toBe("");
  });
  it("refuses everything that moves money in a closed day, the bank too, and accepts what is only owed", async () => {
    const giveTo = await item(a, "people_owe", 1, "Cash for the trip");
    const advance = await item(a, "people_owe", 1, "Salary advance");
    const give = (i: string, kind: "to_person" | "advance") =>
      post(a, "2027-09-05", [line(a.account.people_owe, 500, i), line(bank, -500)], { kind });
    await give(giveTo, "to_person");
    await give(advance, "advance");
    await close(a, "2027-09-06");
    const on = (lines: Line[], kind?: "salary" | "bill" | "person_paid" | "expense" | "adjustment") =>
      refused(post(a, "2027-09-06", lines, kind && { kind, note: "Example" }));
    const spent = (key: string, itemId?: string) => [line(a.account.refund, 100), line(a.account[key], -100, itemId)];
    expect(await on(cash())).toBe("books_day_closed");
    expect(await on([line(a.account.fees, 100), line(petty, -100)])).toBe("books_day_closed");
    expect(await on([line(bank, 100), line(a.account.fees, -100)])).toBe("books_day_closed");
    for (const key of ["card_waiting", "nomod_waiting", "cheque_waiting", "to_check"])
      expect(await on([line(a.account[key], 100, await item(a, key, 1)), line(a.account.fees, -100)])).toBe(
        "books_day_closed",
      );
    // the school's money in somebody's hand, and what somebody paid for the school
    expect(await on(spent("people_owe", giveTo), "expense")).toBe("books_day_closed");
    for (const kind of ["person_paid", "expense"] as const)
      expect(await on(spent("owe_people", await item(a, "owe_people", -1)), kind)).toBe("books_day_closed");
    // what stands for money: a cash difference used up; and an adjustment, which changes the day's figures as well
    expect(await on(spent("cash_over_short", await item(a, "cash_over_short", 1)))).toBe("books_day_closed");
    expect(await on(spent("fees"), "adjustment")).toBe("books_day_closed");
    // no money moves: a bill to pay later, a salary with an advance it takes back
    expect(await on(spent("bills", await item(a, "bills", -1)), "bill")).toBe("");
    expect(await on(spent("people_owe", advance), "salary")).toBe("");
    expect(await refused(post(a, "2027-09-07", cash()))).toBe("");
  });
  it("refuses everything in a closed month, its last day too", async () => {
    const c = await testBooks("BKC", "2027-11-01");
    await closeMonthOf(c, "2027-11");
    const lines = [line(c.account.card_fees, 100), line(c.account.fees, -100)];
    expect(await refused(post(c, "2027-11-01", lines))).toBe("books_month_closed");
    expect(await refused(post(c, "2027-11-30", lines))).toBe("books_month_closed");
    expect(await refused(post(c, "2027-12-01", lines))).toBe("");
    await cleanBooks([c.id]);
  });
  it("a close names the month by its first day, and needs started books", async () => {
    const put = (institutionId: string, month: string) =>
      refused(
        withActor(SUPER, "test", (tx) => tx.insert(monthClose).values({ institutionId, month, closedBy: SUPER })),
      );
    expect(await put(a.id, "2027-09-15")).toBe("books_month_order");
    expect(await put(none.id, "2027-10-01")).toBe("books_not_started");
  });
});

describe("an entry's invoice date", () => {
  it("is kept as typed, and counts on the first day open to it", async () => {
    const c = await testBooks("BKI", "2027-09-10");
    const counts = async (invoiceDate: string | null) => {
      const lines = [line(c.account.refund, 100), line(c.account.cash, -100)];
      const id = await post(c, "2027-11-02", lines, { invoiceDate, invoiceCountsOn: "2020-01-01" });
      const [e] = await db().select().from(bookEntry).where(eq(bookEntry.id, id));
      return [e!.invoiceDate, e!.invoiceCountsOn];
    };
    expect(await counts("2027-08-20")).toEqual(["2027-08-20", "2027-09-10"]); // before the books
    expect(await counts("2027-09-20")).toEqual(["2027-09-20", "2027-09-20"]);
    await closeMonthOf(c, "2027-09");
    expect(await counts("2027-09-20")).toEqual(["2027-09-20", "2027-10-01"]);
    expect(await counts("2027-10-20")).toEqual(["2027-10-20", "2027-10-20"]);
    expect(await counts(null)).toEqual([null, null]);
    await cleanBooks([c.id]);
  });
});

describe("who holds a petty-cash box", () => {
  it("is a person of the same books, and of a petty-cash box only", async () => {
    const person = async (inst: TestBooks) =>
      (
        await withActor(SUPER, "test", (tx) =>
          tx
            .insert(bookParty)
            .values({ institutionId: inst.id, kind: "director", name: "Kavya Example" })
            .returning({ id: bookParty.id }),
        )
      )[0]!.id;
    const hold = (accountId: string, holderId: string) =>
      refused(
        withActor(SUPER, "test", (tx) => tx.update(bookAccount).set({ holderId }).where(eq(bookAccount.id, accountId))),
      );
    const [own, theirs] = [await person(a), await person(b)];
    expect(await hold(petty, own)).toBe("");
    expect(await hold(petty, theirs)).toContain("book_account_holder_fk");
    expect(await hold(bank, own)).toContain("book_account_holder_id");
  });
});

describe("rows a day keeps", () => {
  let c: TestBooks;
  beforeAll(async () => {
    c = await testBooks("BKD", GO_LIVE);
    await close(c, "2027-09-16");
  });
  afterAll(() => cleanBooks([c.id]));
  const aside = (v: Partial<typeof bookSetAside.$inferInsert> = {}) =>
    refused(
      withActor(SUPER, "test", (tx) =>
        tx.insert(bookSetAside).values({
          institutionId: c.id,
          accountId: c.account.cash!,
          amountFils: 500_00,
          fromDay: "2027-09-20",
          note: "Change for the gate",
          createdBy: SUPER,
          ...v,
        }),
      ),
    );
  const count = (day: string, institutionId = c.id) =>
    refused(
      withActor(SUPER, "test", (tx) =>
        tx
          .insert(dayCount)
          .values({ institutionId, day, counted: {}, sentBy: SUPER, sentAt: new Date(`${day}T20:00:00+04:00`) }),
      ),
    );
  it("money is set aside in the cash box or a bank account, from an open day, with its note", async () => {
    expect(await aside()).toBe("");
    expect(await aside({ institutionId: a.id, accountId: bank, amountFils: 0 })).toBe("");
    expect(await aside({ institutionId: a.id, accountId: petty })).toBe("books_account_fixed");
    expect(await aside({ accountId: c.account.fees })).toBe("books_account_fixed");
    expect(await aside({ accountId: b.account.cash })).toContain("book_set_aside_account_fk");
    expect(await aside({ amountFils: -1 })).toContain("book_set_aside_amount");
    expect(await aside({ note: " " })).toContain("book_set_aside_note");
    expect(await aside({ fromDay: "2027-09-16" })).toBe("books_day_closed");
    expect(await aside({ fromDay: "2027-08-31" })).toBe("books_before_go_live");
  });
  it("a count is sent of an open day only", async () => {
    expect(await count("2027-09-17")).toBe("");
    expect(await count("2027-09-16")).toBe("books_day_closed");
    expect(await count("2027-08-31")).toBe("books_before_go_live");
    expect(await count("2027-09-17", none.id)).toBe("books_not_started");
  });
  it("neither changes, and both are in the change log", async () => {
    const run = (q: ReturnType<typeof sql>) => refused(withActor(SUPER, "test", (tx) => tx.execute(q)));
    for (const t of ["book_set_aside", "day_count"]) {
      const kept = `${t} rows are kept: a correction is a new row`;
      expect(await run(sql`update ${sql.identifier(t)} set institution_id = ${b.id}`)).toBe(kept);
      expect(await run(sql`delete from ${sql.identifier(t)}`)).toBe(kept);
      expect(await run(sql`truncate ${sql.identifier(t)}`)).toMatch(/rows are kept/);
      const [log] = await db().execute<{ n: number }>(
        sql`select count(*)::int as n from change_log where table_name = ${t}`,
      );
      expect(log!.n).toBeGreaterThan(0);
    }
  });
});

describe("a month a VAT payment settled", () => {
  it("is closed, stays with its one entry, and is freed only by that entry's reversal", async () => {
    const month = "2027-09-01";
    await closeMonthOf(b, "2027-09");
    const vat = (kind: "vat_paid" | "vat_refunded" | "transfer" | "reversal", over = {}) =>
      post(b, "2027-10-02", [line(b.account.vat_difference!, 100), line(b.account.cash!, -100)], { kind, ...over });
    const settle = (of: string, entryId: string) =>
      refused(
        withActor(SUPER, "test", (tx) =>
          tx.insert(vatSettledMonth).values({ institutionId: b.id, month: of, entryId }),
        ),
      );
    const [paid, again, other] = [await vat("vat_paid"), await vat("vat_refunded"), await vat("transfer")];
    expect(await settle(month, other)).toBe("vat_month_fixed");
    expect(await settle("2027-10-01", paid)).toContain("vat_settled_month_closed_fk");
    expect(await settle(month, paid)).toBe("");
    expect(await settle(month, again)).toContain("vat_settled_month_once");

    const set = (v: Partial<typeof vatSettledMonth.$inferInsert>) =>
      refused(
        withActor(SUPER, "test", (tx) => tx.update(vatSettledMonth).set(v).where(eq(vatSettledMonth.entryId, paid))),
      );
    expect(await set({ entryId: again })).toBe("vat_month_fixed");
    expect(await set({ freedBy: again })).toBe("vat_month_fixed");
    const undo = await vat("reversal", { reversesId: paid });
    expect(await set({ freedBy: undo })).toBe("");
    expect(await set({ freedBy: null })).toBe("vat_month_fixed");
    const remove = withActor(SUPER, "test", (tx) =>
      tx.delete(vatSettledMonth).where(eq(vatSettledMonth.entryId, paid)),
    );
    expect(await refused(remove)).toBe("vat_month_fixed");
    expect(await settle(month, again)).toBe("");
  });
});

describe("two people at the same moment", () => {
  /** Runs `first` and holds its transaction open until `second` waits for it, then lets both finish. */
  const race = async (first: (tx: Tx) => Promise<unknown>, second: () => Promise<unknown>) => {
    let release!: () => void;
    let written!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const ready = new Promise<void>((r) => (written = r));
    const one = withActor(SUPER, "test", async (tx) => {
      await first(tx);
      written();
      await held;
    });
    await ready;
    let done = false;
    const two = refused(second()).finally(() => (done = true));
    await new Promise((r) => setTimeout(r, 300));
    const waited = !done;
    release();
    await one;
    return { waited, second: await two };
  };
  const cashOn = (day: string) => (tx: Tx) => write(tx, a, day, [line(bank, 100), line(a.account.cash, -100)]);

  it("a day's close waits for a cash entry being saved", async () => {
    expect(await race(cashOn("2027-09-13"), () => close(a, "2027-09-13"))).toEqual({ waited: true, second: "" });
  });
  it("a cash entry waits for the close, and is then refused", async () => {
    const next = (tx: Tx) => putDay(tx, "2027-09-14");
    expect(await race(next, () => withActor(SUPER, "test", cashOn("2027-09-14")))).toEqual({
      waited: true,
      second: "books_day_closed",
    });
  });
  it("one bill is not paid twice", async () => {
    const bill = await item(a, "bills", -1);
    await post(a, "2027-09-15", [line(a.account.refund, 10000), line(a.account.bills, -10000, bill)]);
    const pay = (tx: Tx) => write(tx, a, "2027-09-15", [line(a.account.bills, 6000, bill), line(bank, -6000)]);
    expect(await race(pay, () => withActor(SUPER, "test", pay))).toEqual({ waited: true, second: "books_item_passed" });
  });
});

describe("open items", () => {
  it("an item cannot pass zero, on either side", async () => {
    const bill = await item(a, "bills", -1);
    const pay = (fils: number) => post(a, "2027-09-16", [line(a.account.bills, fils, bill), line(bank, -fils)]);
    expect(await refused(pay(100))).toBe("books_item_passed"); // nothing is owed yet
    await post(a, "2027-09-16", [line(a.account.refund, 10000), line(a.account.bills, -10000, bill)]);
    expect(await refused(pay(10001))).toBe("books_item_passed");
    expect(await refused(pay(4000))).toBe("");
    expect(await refused(pay(6000))).toBe("");
    expect(await refused(pay(1))).toBe("books_item_passed");
    const debt = await item(a, "people_owe", 1);
    expect(await refused(post(a, "2027-09-16", [line(bank, 1), line(a.account.people_owe, -1, debt)]))).toBe(
      "books_item_passed",
    );
  });
  it("an account kept by item needs one", async () => {
    expect(await refused(post(a, "2027-09-16", [line(a.account.bills, -100), line(bank, 100)]))).toBe(
      "books_item_missing",
    );
  });
  it("a line stays inside its institution and its item's account", async () => {
    const theirs = await item(b, "bills", -1);
    const mine = await item(a, "bills", -1);
    const other = (l: Line) => refused(post(a, "2027-09-16", [l, line(bank, 100)]));
    expect(await other(line(b.account.cash, -100))).toContain("book_line_account_fk");
    expect(await other(line(a.account.bills, -100, theirs))).toContain("book_line_item_fk");
    expect(await other(line(a.account.owe_people, -100, mine))).toContain("book_line_item_fk");
  });
});

describe("what an entry says", () => {
  const lines = () => [line(bank, 100), line(a.account.fees, -100)];
  it.each<[string, Partial<typeof bookEntry.$inferInsert>, string]>([
    ["a fee without its payment", { kind: "fee" }, "book_entry_source"],
    ["a reversal of nothing", { kind: "reversal" }, "book_entry_reversal"],
    ["an adjustment without a note", { kind: "adjustment", note: " " }, "book_entry_note"],
    ["a bill with half its figures", { kind: "expense", beforeVatFils: 100, vatFils: 5 }, "book_entry_bill"],
    [
      "a deduction without its reason",
      { kind: "expense", beforeVatFils: 100, vatFils: 5, deductionFils: 10, extraFils: 0 },
      "book_entry_bill_reasons",
    ],
  ])("refuses %s", async (_, over, constraint) => {
    expect(await refused(post(a, "2027-09-17", lines(), over))).toContain(`"${constraint}"`);
  });
  it.each(["payment", "refund"] as const)("a %s is in its own institution's books, never the other's", async (kind) => {
    // the other institution's payment or refund, and what names it, in one transaction that is always taken back
    const named = (by: TestBooks, what: "entry" | "item") =>
      refused(
        withActor(SUPER, "test", async (tx) => {
          const money = {
            enrolmentId: crypto.randomUUID(),
            institutionId: b.id,
            academicYearId: YEAR,
            amount: 105,
            mode: "cash" as const,
            beforeVatFils: 10000,
            vatFils: 500,
            createdBy: SUPER,
          };
          const no = `BKB-${crypto.randomUUID()}`;
          await tx.execute(sql`set local session_replication_role = replica`); // no pupil is needed for this
          const [{ id }] =
            kind === "payment"
              ? await tx
                  .insert(payment)
                  .values({ ...money, receivedOn: "2026-12-01", receiptNo: no })
                  .returning({ id: payment.id })
              : await tx
                  .insert(refund)
                  .values({ ...money, term: 1, refundedOn: "2026-12-01", reason: "Example", creditNoteNo: no })
                  .returning({ id: refund.id });
          await tx.execute(sql`set local session_replication_role = origin`);
          const source = kind === "payment" ? { paymentId: id } : { refundId: id };
          if (what === "entry")
            await write(tx, by, "2027-10-05", [], { kind: kind === "payment" ? "fee" : "refund", ...source });
          else
            await tx.insert(bookItem).values({
              institutionId: by.id,
              accountId: by.account.card_waiting,
              side: 1,
              what: "Example",
              openedOn: GO_LIVE,
              ...source,
            });
          throw new Error("accepted");
        }),
      );
    for (const what of ["entry", "item"] as const) {
      expect(await named(b, what)).toBe("accepted");
      expect(await named(a, what)).toContain(`book_${what}_${kind}_fk`);
    }
  });
  it("an entry is reversed once", async () => {
    const id = await post(a, "2027-09-17", lines());
    const reverse = () =>
      post(a, "2027-09-18", [line(bank, -100), line(a.account.fees, 100)], { kind: "reversal", reversesId: id });
    expect(await refused(reverse())).toBe("");
    expect(await refused(reverse())).toContain("book_entry_reverses_id_unique");
  });
  it("the books start once", async () => {
    const again = withActor(SUPER, "test", (tx) =>
      tx.insert(books).values({ institutionId: a.id, goLive: GO_LIVE, startedBy: SUPER }),
    );
    expect(await refused(again)).toContain("books_institution_id_unique");
  });
});
