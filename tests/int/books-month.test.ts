import "./setup";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { monthEnd, nextDay } from "@/lib/books/dates";
import { entry, move, type Line } from "@/lib/books/rules";
import { banksOf, matchOf, monthToClose } from "@/lib/db/books/month";
import { db } from "@/lib/db/client";
import { bankMatch, bookAccount, bookEntry, bookItem, dayClose, monthClose } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { openingInput } from "@/lib/validators/books";
import { cancelInput } from "@/lib/validators/collection";
import { chooseAccount } from "@/lib/workflows/books/day";
import { closeMonth, finishMatch, tickLine } from "@/lib/workflows/books/month";
import { postEntry } from "@/lib/workflows/books/post";
import { saveOpening } from "@/lib/workflows/books/setup";
import { cancelReceipt } from "@/lib/workflows/collection/money";
import { ADMIN, ago, cleanBooks, close, entries, paid, pupil, SUPER, testBooks, TODAY, type TestBooks } from "./books";
import { authUserFor } from "./users";

// M17 task 12, Bank match and month close (A8): the wireframe's September through the real actions, on last month.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { addBankLineAction, addEntryAction, closeMonthAction, finishMatchAction, tickLineAction } =
  await import("@/lib/actions/books");

const THIS = TODAY.slice(0, 7);
const MONTH = ago(Number(TODAY.slice(8))).slice(0, 7);
const on = (day: number) => `${MONTH}-${String(day).padStart(2, "0")}`;
const LAST = monthEnd(MONTH);
const LINES = [-58_000_00, 31_027_50, 20_475_00, 74_658_00, 5_250_00, 2_100_00];
let a: TestBooks;
let bank: string;
let child: string;

type Action = typeof finishMatchAction;
const send = async (action: Action, fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  const r = await action(a.id, undefined, f);
  return r.ok ? "ok" : r.error.code;
};
const tick = async (line: string, to = "yes", month = MONTH) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ account: bank, month, line, on: to })) f.set(k, v);
  const r = await tickLineAction(a.id, f);
  return r.ok ? "ok" : r.error.code;
};
const finish = (statement: string, month = MONTH) => send(finishMatchAction, { account: bank, month, statement });
const closing = () => send(closeMonthAction, { month: MONTH });
const post = (day: string, what: string, lines: Line[], kind: "opening" | "adjustment" = "adjustment") =>
  withActor(SUPER, "test", (tx) =>
    postEntry(tx, { institutionId: a.id, kind, entryDate: day, what, note: what, createdBy: SUPER }, lines),
  );
const match = (month = MONTH) => matchOf(db(), a.id, bank, month);
const lineOf = async (fils: number, month = MONTH) => (await match(month)).lines.find((l) => l.fils === fils)!.id;
const state = () => monthToClose(db(), a.id, on(1), TODAY);

beforeAll(async () => {
  a = await testBooks("BKM", on(1));
  session.user = authUserFor(SUPER, "accountant", a.id);
  child = await pupil(a.id);
  [{ id: bank }] = await withActor(SUPER, "test", (tx) =>
    tx
      .insert(bookAccount)
      .values({ institutionId: a.id, type: "bank", name: "Example Bank" })
      .returning({ id: bookAccount.id }),
  );
  const at = { account: bank };
  await post(on(1), "Opening balances", entry([at, 150_000_00], [{ key: "opening" }, -150_000_00]), "opening");
  await post(on(1), "Salaries paid", move(at, { key: "opening" }, 58_000_00));
  await post(on(20), "Card payout", move({ key: "others" }, at, 31_027_50));
  await post(on(22), "Nomod payout", move({ key: "others" }, at, 20_475_00));
  await post(on(25), "Fees by transfer", move({ key: "others" }, at, 74_658_00));
  await post(LAST, "A transfer of the last day", move({ key: "others" }, at, 5_250_00));
  await close(a, on(10));
  await paid(child, 2100, on(9), "account_transfer"); // recorded late: it counts today, the bank has it since the 9th
}, 60_000);
afterAll(() => cleanBooks([a.id]));

describe("Bank match (A8, plan M17 decision 10)", () => {
  it("starts from what the bank held at the go-live and offers the month's lines", async () => {
    const m = await match();
    expect([m.carried, m.finished]).toEqual([150_000_00, null]);
    expect(m.lines.map((l) => l.fils)).toEqual(LINES);
    expect(m.lines.at(-1)).toMatchObject({ kind: "fee", date: TODAY });
    expect(await banksOf(db(), a.id)).toMatchObject([{ id: bank, matchedTo: null, next: MONTH }]);
  });

  it("keeps each tick, and takes it off again", async () => {
    for (const fils of LINES) expect(await tick(await lineOf(fils))).toBe("ok");
    const last = await lineOf(5_250_00);
    expect(await tick(last)).toBe("ok"); // ticked twice, as in two windows
    expect(await tick(last, "no")).toBe("ok");
    expect((await match()).lines.filter((l) => !l.ticked).map((l) => l.id)).toEqual([last]);
  });

  it("takes the months in order, and only lines of the account", async () => {
    expect(await tick(await lineOf(5_250_00), "yes", THIS)).toBe("order");
    expect(await finish("0", THIS)).toBe(monthEnd(THIS) >= TODAY ? "not_over" : "order");
    expect(await tick(crypto.randomUUID())).toBe("not_found");
  });

  it("is over the day after its last one, not on it (DR-34)", async () => {
    const at = (day: string) => monthToClose(db(), a.id, on(1), day);
    expect([(await at(LAST)).over, (await at(nextDay(LAST))).over]).toEqual([false, true]);
    expect(await finishMatch(SUPER, { institutionId: a.id, account: bank, month: MONTH, statement: 0 }, LAST)).toMatchObject({ error: { code: "not_over" } }); // prettier-ignore
  });

  it("finishes only when the ticked lines come to the statement", async () => {
    expect(await finish("220,235.50")).toBe("difference"); // the bank charge is not in the books yet
    const charge = { account: bank, month: MONTH, kind: "bank_charge", date: LAST, amount: "25" };
    expect(await send(addBankLineAction, { ...charge, date: TODAY })).toBe("date");
    expect(await send(addBankLineAction, charge)).toBe("ok");
    expect((await entries(a.id)).filter((e) => e.kind === "bank_charge")).toEqual([
      { kind: "bank_charge", day: LAST, late: false, lines: { bank_charges: 25, "Example Bank": -25 } },
    ]);
    expect(await send(addBankLineAction, { ...charge, kind: "bank_interest", amount: "10" })).toBe("ok");
    expect(await finish("220,235.50")).toBe("difference");
    expect(await tick(await lineOf(10_00), "no")).toBe("ok");
    expect(await finish("220,235.50")).toBe("ok");
  });

  it("keeps the opening list as it is from then on", async () => {
    const one = await testBooks("BKN", on(1));
    const [{ id: theirs }] = await withActor(SUPER, "test", async (tx) => {
      const bankOf = await tx
        .insert(bookAccount)
        .values({ institutionId: one.id, type: "bank", name: "Example Bank" })
        .returning({ id: bookAccount.id });
      await tx.insert(bankMatch).values({
        institutionId: one.id,
        accountId: bankOf[0].id,
        month: on(1),
        statementFils: 0,
        finishedBy: SUPER,
        finishedAt: new Date(),
      });
      return bankOf;
    });
    const list = openingInput.parse({ institutionId: one.id, goLive: on(1), balance: { [theirs]: "1,000.00" } });
    expect(await saveOpening(SUPER, list, TODAY)).toMatchObject({ ok: false, error: { code: "matched" } });
    await cleanBooks([one.id]);
  });

  it("starts where the bank's first money was, and goes on until the last line of a switched-off account", async () => {
    const one = await testBooks("BKO", on(1));
    const pupilOf = await pupil(one.id);
    const [{ id: account }] = await withActor(SUPER, "test", (tx) =>
      tx
        .insert(bookAccount)
        .values({ institutionId: one.id, type: "bank", name: "Example Bank" })
        .returning({ id: bookAccount.id }),
    );
    const next = async () => (await banksOf(db(), one.id))[0].next;
    expect(await next()).toBeNull();
    await close(one, on(10));
    await paid(pupilOf, 2100, on(9), "account_transfer"); // counts today, and is the first money the account ever had
    expect(await next()).toBe(MONTH);
    // the same for one that waited in To check until its account was chosen, which is cancelled today
    const { paymentId } = await paid(pupilOf, 1050, on(8), "other");
    const [{ item }] = await db()
      .select({ item: bookItem.id })
      .from(bookItem)
      .where(eq(bookItem.institutionId, one.id));
    expect(await chooseAccount(SUPER, { institutionId: one.id, item, account }, TODAY)).toEqual({ ok: true });
    expect((await cancelReceipt(ADMIN, cancelInput.parse({ paymentId, reason: "Example" }), TODAY)).ok).toBe(true);

    // moved out on the last day, which only the next statement shows; the account is switched off then
    await withActor(SUPER, "test", async (tx) => {
      const of = { institutionId: one.id, entryDate: LAST, what: "Moved", note: "Moved", createdBy: SUPER };
      await postEntry(tx, { ...of, kind: "adjustment" }, move({ account }, { key: "others" }, 2100_00));
      await tx.update(bookAccount).set({ isActive: false }).where(eq(bookAccount.id, account));
    });
    const of = { institutionId: one.id, account };
    const ticks = async (month: string, fils: number[]) => {
      const { lines } = await matchOf(db(), one.id, account, month);
      for (const f of fils) {
        const line = lines.find((l) => l.fils === f)!.id;
        expect(await tickLine(SUPER, { ...of, month, line, on: true })).toEqual({ ok: true });
      }
      return lines.filter((l) => !l.later).map((l) => l.fils);
    };
    expect(await ticks(MONTH, [2100_00, 1050_00])).toEqual([-2100_00, 2100_00, 1050_00]); // the cancel is this month's
    expect(await finishMatch(SUPER, { ...of, month: MONTH, statement: 3150_00 }, TODAY)).toEqual({ ok: true });
    expect(await next()).toBe(THIS);
    expect(await ticks(THIS, [-2100_00, -1050_00])).toHaveLength(2);
    expect(await next()).toBe(THIS); // until that month is finished too
    await withActor(SUPER, "test", (tx) =>
      tx
        .update(bankMatch)
        .set({ statementFils: 0, finishedBy: SUPER, finishedAt: new Date() })
        .where(and(eq(bankMatch.accountId, account), eq(bankMatch.month, `${THIS}-01`))),
    );
    expect(await next()).toBeNull();
    await cleanBooks([one.id]);
  });

  it("is closed then: nothing in it changes, and the line left over is offered next month", async () => {
    const m = await match();
    expect(m.finished).toMatchObject({ statement: 220_235_50 });
    expect(m.lines).toHaveLength(6);
    expect(await tick(m.lines[0].id, "no")).toBe("order");
    expect(await finish("1")).toBe("order");
    const next = await match(THIS);
    expect(next.carried).toBe(220_235_50);
    expect(next.lines.map((l) => [l.fils, l.ticked])).toEqual([
      [5_250_00, false],
      [10_00, false],
    ]);
  });
});

describe("A finished match, past the screens", () => {
  it("is kept by the database: its statement and its ticks", async () => {
    const write = (q: ReturnType<typeof sql>) =>
      withActor(SUPER, "test", (tx) => tx.execute(q)).then(
        () => "written",
        (e: { cause?: Error }) => e.cause?.message,
      );
    const ticked = (await match()).lines[0].id;
    const left = await lineOf(5_250_00, THIS);
    const finished = sql`account_id = ${bank} and month = ${on(1)}`;
    for (const q of [
      sql`update bank_match set statement_fils = 1 where ${finished}`,
      sql`delete from bank_match where ${finished}`,
      sql`insert into bank_match_line (institution_id, match_id, account_id, line_id)
        select institution_id, id, account_id, ${left}::uuid from bank_match where ${finished}`,
      sql`update bank_match_line set line_id = ${left} where line_id = ${ticked}`,
      sql`delete from bank_match_line where line_id = ${ticked}`,
    ])
      expect(await write(q)).toBe("books_match_finished");
    for (const q of [sql`truncate bank_match cascade`, sql`truncate bank_match_line`])
      expect(await write(q)).toMatch(/rows are kept/);
    expect((await match()).finished).toMatchObject({ statement: 220_235_50 });
  });
});

describe("a bank movement whose day is closed (ADR-066)", () => {
  let one: TestBooks;
  let account: string;
  const act = async (action: Action, fields: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ account, month: MONTH, ...fields })) f.set(k, v);
    const r = await action(one.id, undefined, f);
    return r.ok ? "ok" : r.error.code;
  };
  const of = (month = MONTH) => matchOf(db(), one.id, account, month);
  const late = async (kind: string) => (await of()).lines.find((l) => l.kind === kind)!;
  beforeAll(async () => {
    one = await testBooks("BKL", on(1));
    session.user = { ...authUserFor(SUPER, "accountant", a.id, one.id) };
    await withActor(SUPER, "test", async (tx) => {
      [{ id: account }] = await tx
        .insert(bookAccount)
        .values({ institutionId: one.id, type: "bank", name: "Example Bank" })
        .returning({ id: bookAccount.id });
      const head = { institutionId: one.id, entryDate: on(1), what: "Opening balances", createdBy: SUPER } as const;
      await postEntry(tx, { ...head, kind: "opening" }, entry([{ account }, 1000_00], [{ key: "opening" }, -1000_00]));
    });
    await close(one, LAST);
  });
  afterAll(() => cleanBooks([one.id]));

  it("a charge found in its month's match counts today, keeps the bank's date, and is ticked there", async () => {
    expect(await act(addBankLineAction as Action, { kind: "bank_charge", date: LAST, amount: "25" })).toBe("ok");
    const [row] = await db()
      .select()
      .from(bookEntry)
      .where(and(eq(bookEntry.institutionId, one.id), eq(bookEntry.kind, "bank_charge")));
    expect(row).toMatchObject({ entryDate: TODAY, late: true, invoiceDate: LAST, invoiceCountsOn: LAST });
    expect(await late("bank_charge")).toMatchObject({ fils: -25_00, ticked: true, later: true });
  });
  it("a transfer entered today is ticked in the month the bank shows it, and then no more in this one", async () => {
    const moved = new FormData();
    for (const [k, v] of Object.entries({ form: "transfer", date: TODAY, money: account, to: one.account.cash, amount: "100" })) moved.set(k, v); // prettier-ignore
    expect((await addEntryAction(one.id, undefined, moved)).ok).toBe(true);
    const transfer = await late("transfer");
    expect(transfer).toMatchObject({ fils: -100_00, ticked: false, later: true });
    const f = new FormData();
    for (const [k, v] of Object.entries({ account, month: MONTH, line: transfer.id, on: "yes" })) f.set(k, v);
    expect(await tickLineAction(one.id, f)).toEqual({ ok: true });
    expect(await act(finishMatchAction, { statement: "875" })).toBe("ok");
    expect((await of(THIS)).lines).toEqual([]);
    expect((await of(THIS)).carried).toBe(875_00);
    expect((await of()).lines).toHaveLength(2);
  });
});

describe("Month close (A8)", () => {
  it("waits for its days, for To check and for every bank account", async () => {
    await paid(child, 1050, on(27), "other"); // nobody has said where this money went
    expect(await state()).toMatchObject({ month: MONTH, over: true, openDay: on(20), toCheck: 1, unmatched: [] });
    expect((await state()).days).toEqual({ closed: 19, of: Number(LAST.slice(8)) });
    expect(await closing()).toBe("day_open");
    const [second] = await withActor(SUPER, "test", (tx) =>
      tx
        .insert(bookAccount)
        .values({ institutionId: a.id, type: "bank", name: "Second Example Bank" })
        .returning({ id: bookAccount.id }),
    );
    expect((await state()).unmatched).toEqual([]); // nothing in it, so no statement to match
    await post(on(28), "Moved", move({ key: "others" }, { account: second.id }, 100_00));
    await close(a, LAST); // a day only the bank moved on is closed by somebody too
    expect(await closing()).toBe("to_check");
    await withActor(SUPER, "test", (tx) =>
      tx.update(bookItem).set({ note: "Asked the parent" }).where(eq(bookItem.institutionId, a.id)),
    );
    expect(await state()).toMatchObject({ ready: false, unmatched: [{ name: "Second Example Bank" }] });
    expect(await closing()).toBe("unmatched");
    const [line] = (await matchOf(db(), a.id, second.id, MONTH)).lines;
    const of = { account: second.id, month: MONTH };
    const f = new FormData();
    for (const [k, v] of Object.entries({ ...of, line: line.id, on: "yes" })) f.set(k, v);
    expect(await tickLineAction(a.id, f)).toEqual({ ok: true });
    expect(await send(finishMatchAction, { ...of, statement: "100" })).toBe("ok");
  });

  it("closes in order, once", async () => {
    expect(await send(closeMonthAction, { month: THIS })).toBe("earlier_open");
    expect(await closing()).toBe("ok");
    expect(await closing()).toBe("closed");
    expect(await state()).toMatchObject({ month: THIS });
  });
  it("closes the quiet days at its end with it", async () => {
    const quiet = await testBooks("BKQ", on(1));
    await close(quiet, on(10));
    expect(await closeMonth(SUPER, { institutionId: quiet.id, month: MONTH }, TODAY)).toEqual({ ok: true });
    expect(await db().$count(dayClose, eq(dayClose.institutionId, quiet.id))).toBe(Number(LAST.slice(8)));
    await cleanBooks([quiet.id]);
  });

  it("a close dated ahead refused by the database, and a month before its turn or its days (DR-36)", async () => {
    const one = await testBooks("BKP", on(1));
    const put = (month: string, closedAt = new Date()) =>
      withActor(SUPER, "test", (tx) =>
        tx.insert(monthClose).values({ institutionId: one.id, month: `${month}-01`, closedBy: SUPER, closedAt }),
      ).then(
        () => "closed",
        (e: { cause?: Error }) => e.cause?.message,
      );
    expect(await put(MONTH)).toBe("books_days_open");
    await close(one, LAST);
    expect(await put(THIS)).toBe("books_month_order");
    expect(await put(MONTH, new Date(`${LAST}T20:00:00+04:00`))).toContain("month_close_over"); // on its last day
    expect(await put(MONTH)).toBe("closed");
    expect(await put(MONTH)).toBe("books_month_order");
    await cleanBooks([one.id]);
  });

  it("is refused by the database to anything dated in it", async () => {
    const said = (e: unknown) => String((e as { cause?: Error }).cause?.message);
    const into = (lines: Line[]) => post(on(15), "Late", lines).catch(said);
    expect(await into(move({ key: "others" }, { account: bank }, 100))).toBe("books_month_closed");
    expect(await into(move({ key: "others" }, { key: "cash" }, 100))).toBe("books_month_closed");
    const rent = { form: "transfer", date: on(15), money: a.account.cash, to: bank, amount: "10" };
    expect(await send(addEntryAction as Action, rent)).toBe("books_month_closed");
  });

  it("a fee of that month recorded now counts today, marked late", async () => {
    await paid(child, 1050, on(29), "pos");
    expect((await entries(a.id)).at(-1)).toMatchObject({ kind: "fee", day: TODAY, late: true });
  });
});
