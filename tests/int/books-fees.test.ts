import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nextDay } from "@/lib/books/dates";
import { ACCOUNT_KEYS, settle, type Line } from "@/lib/books/rules";
import { entriesList } from "@/lib/db/books/entries";
import { reportOf } from "@/lib/db/books/reports";
import { db } from "@/lib/db/client";
import { bookAccount, bookItem } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { parseReportQuery } from "@/lib/validators/books";
import { cancelInput, refundInput } from "@/lib/validators/collection";
import { chooseAccount } from "@/lib/workflows/books/day";
import { postEntry } from "@/lib/workflows/books/post";
import { startBooks } from "@/lib/workflows/books/start";
import { cancelReceipt, refundOverpaid } from "@/lib/workflows/collection/money";
import {
  ADMIN,
  ago,
  balance,
  cleanBooks,
  close,
  entries,
  lowerTuition,
  paid,
  pay,
  pupil,
  SUPER,
  testBooks,
  TODAY,
  type TestBooks,
} from "./books";

// M17 task 3: Fee collection's money reaches the books by itself, from the go-live date on.
const GO_LIVE = ago(30);

const made: string[] = [];
async function school(name: string, goLive: string | null = GO_LIVE): Promise<TestBooks> {
  const b = await testBooks(name, goLive);
  made.push(b.id);
  return b;
}
afterAll(() => cleanBooks(made));

const cancel = (paymentId: string) =>
  cancelReceipt(ADMIN, cancelInput.parse({ paymentId, reason: "Typed twice" }), TODAY);
const refund = (enrolmentId: string, term: number, amount: number, refundedOn = TODAY) =>
  refundOverpaid(
    ADMIN,
    refundInput(TODAY).parse({
      enrolmentId,
      term,
      amount,
      refundedOn,
      mode: "cash",
      reference: "",
      reason: "Paid twice",
    }),
    TODAY,
  );
const last = async (b: TestBooks) => (await entries(b.id)).at(-1);

const start = (institutionId: string, balances: Line[] = []) =>
  withActor(SUPER, "test", (tx) =>
    startBooks(tx, { institutionId, goLive: GO_LIVE, startedBy: SUPER }, balances, TODAY),
  );

it("the accounts Raiz posts to are the ones every institution has", async () => {
  const b = await school("KEYS", null);
  expect(Object.keys(b.account).sort()).toEqual([...ACCOUNT_KEYS].sort());
});

describe("startBooks (plan M17, decision 6)", () => {
  let b: TestBooks;
  beforeAll(async () => {
    b = await school("START", null);
    await withActor(SUPER, "test", (tx) =>
      tx.insert(bookAccount).values({ institutionId: b.id, type: "bank", name: "Bank account 1" }),
    );
  });

  it("nothing posts before it", async () => {
    const e = await pupil(b.id);
    await paid(e, 1000, ago(31)); // before the go-live date: inside the opening balances
    await paid(e, 1260, GO_LIVE);
    const gone = await paid(e, 2100, ago(5), "account_transfer");
    await paid(e, 1050, ago(3), "pos");
    expect(await cancel(gone.paymentId)).toMatchObject({ ok: true });
    await lowerTuition(e, 3000); // Term 1 comes to 900 and is overpaid
    expect(await refund(e, 1, 525)).toMatchObject({ ok: true });
    expect(await entries(b.id)).toEqual([]);
  });

  it("posts the opening balances, then each payment, cancel and refund since once", async () => {
    const balances: Line[] = [
      { at: { key: "cash" }, fils: 200000 },
      { at: { opens: { key: "bills", what: "August" } }, fils: -315000 },
    ];
    expect(await start(b.id, balances)).toBe(true);
    expect(await entries(b.id)).toEqual([
      { kind: "opening", day: GO_LIVE, late: false, lines: { cash: 2000, bills: -3150, opening: 1150 } },
      { kind: "fee", day: GO_LIVE, late: false, lines: { cash: 1260, fees: -1200, vat_owed: -60 } },
      { kind: "fee", day: ago(5), late: false, lines: { "Bank account 1": 2100, fees: -2000, vat_owed: -100 } },
      { kind: "fee", day: ago(3), late: false, lines: { card_waiting: 1050, fees: -1000, vat_owed: -50 } },
      { kind: "fee_cancel", day: TODAY, late: false, lines: { "Bank account 1": -2100, fees: 2000, vat_owed: 100 } },
      { kind: "refund", day: TODAY, late: false, lines: { cash: -525, refund: 500, vat_owed: 25 } },
    ]);
  });

  it("starts once", async () => {
    expect(await start(b.id)).toBe(false);
    expect(await entries(b.id)).toHaveLength(6);
  });

  it("Entries knows which payment's receipt is cancelled", async () => {
    const fees = (await entriesList(db(), b.id, { month: null })).filter((e) => e.kind === "fee");
    expect(fees.map((e) => [e.fils, e.cancelled]).sort()).toEqual([
      [105000, false],
      [126000, false],
      [210000, true],
    ]);
  });

  it("a second bank account leaves old payments where they were and sends new ones to To check", async () => {
    await withActor(SUPER, "test", (tx) =>
      tx.insert(bookAccount).values({ institutionId: b.id, type: "bank", name: "Bank account 2" }),
    );
    await paid(await pupil(b.id), 105, TODAY, "account_transfer");
    const all = await entries(b.id);
    expect(all.filter((e) => "Bank account 1" in e.lines)).toHaveLength(2);
    expect(all.filter((e) => "to_check" in e.lines).map((e) => e.lines)).toEqual([
      { to_check: 105, fees: -100, vat_owed: -5 },
    ]);
  });

  it("a payment made at the same moment is in the books once", async () => {
    const c = await school("RACE", null);
    const pupils = await Promise.all([1, 2, 3, 4].map(() => pupil(c.id)));
    const [started] = await Promise.all([start(c.id), ...pupils.map((e) => paid(e, 105))]);
    expect(started).toBe(true);
    expect(await balance(c, "cash")).toBe(420);
  });
});

describe("Fee collection posts as it happens (plan M17, decisions 4 and 5)", () => {
  it("a payment, its cancel and a refund; a refused one posts nothing", async () => {
    const b = await school("LIVE");
    const e = await pupil(b.id);
    const r = await paid(e, 3317, TODAY, "nomod");
    expect(await last(b)).toEqual({
      kind: "fee",
      day: TODAY,
      late: false,
      lines: { nomod_waiting: 3317, fees: -3159.05, vat_owed: -157.95 },
    });
    const [item] = await db().select().from(bookItem).where(eq(bookItem.paymentId, r.paymentId));
    expect(item).toMatchObject({ what: r.receiptNo, reference: "REF-1", side: 1 });

    expect(await pay(e, 99_999)).toMatchObject({ ok: false, code: "over_balance" });
    expect(await entries(b.id)).toHaveLength(1);

    expect(await cancel(r.paymentId)).toMatchObject({ ok: true });
    expect((await last(b))?.lines).toEqual({ nomod_waiting: -3317, fees: 3159.05, vat_owed: 157.95 });
    expect(await balance(b, "nomod_waiting")).toBe(0);
    expect(await cancel(r.paymentId)).toMatchObject({ ok: false, code: "already_cancelled" });
    expect(await entries(b.id)).toHaveLength(2);
  });

  it("money received before the books started stays out; its later cancel counts on its day (DR-66)", async () => {
    const back = { kind: "fee_cancel", day: TODAY, late: false, lines: { cash: -1050, fees: 1000, vat_owed: 50 } };
    const b = await school("OLD");
    const r = await paid(await pupil(b.id), 1050, ago(31));
    expect(await entries(b.id)).toEqual([]);
    expect(await cancel(r.paymentId)).toMatchObject({ ok: true });
    expect(await entries(b.id)).toEqual([back]);
    const of = [{ id: b.id, name: "Example" }];
    const on = parseReportQuery({ from: TODAY }, TODAY, [{ goLive: GO_LIVE, yearMonth: 4 }]);
    const [owed] = (await reportOf(db(), "vat-summary", of, on)).rows;
    expect(owed!.fils).toEqual([-50_00]); // the credit note's VAT, off this month's
    // the same when the books start after the cancel
    const late = await school("OLDER", null);
    const old = await paid(await pupil(late.id), 1050, ago(31));
    expect(await cancel(old.paymentId)).toMatchObject({ ok: true });
    expect(await start(late.id)).toBe(true);
    expect(await entries(late.id)).toEqual([back]);
  });

  it("a cancel after the payout opens a minus item for the next one", async () => {
    const b = await school("PAYOUT");
    const r = await paid(await pupil(b.id), 2100, ago(3), "pos");
    const [item] = await db().select().from(bookItem).where(eq(bookItem.paymentId, r.paymentId));
    await withActor(SUPER, "test", (tx) =>
      postEntry(
        tx,
        { institutionId: b.id, kind: "settle", entryDate: ago(1), what: "Card payout", createdBy: SUPER },
        settle([{ item: item.id, fils: 210000 }], 206850, { key: "cash" })!,
      ),
    );
    expect(await balance(b, "card_waiting")).toBe(0);
    expect(await cancel(r.paymentId)).toMatchObject({ ok: true });
    expect(await balance(b, "card_waiting")).toBe(-2100);
    const items = await db().select().from(bookItem).where(eq(bookItem.paymentId, r.paymentId)).orderBy(bookItem.side);
    expect(items.map((i) => [i.side, i.what])).toEqual([
      [-1, r.receiptNo],
      [1, r.receiptNo],
    ]);
  });

  it("a fee of a closed day counts today and is marked late; with today closed, tomorrow", async () => {
    const b = await school("LATE");
    const e = await pupil(b.id);
    await close(b, ago(2));
    await paid(e, 105, ago(2));
    expect(await last(b)).toMatchObject({ kind: "fee", day: TODAY, late: true });
    await paid(e, 105, ago(1));
    expect((await entries(b.id)).filter((x) => !x.late)).toMatchObject([{ day: ago(1) }]);
    await close(b, TODAY);
    await paid(e, 210, TODAY);
    expect(await last(b)).toMatchObject({ day: nextDay(TODAY), late: true, lines: { cash: 210 } });
  });

  it("cash already counted is set against that day's surplus, and goes back there when the receipt is cancelled", async () => {
    const b = await school("SURPLUS");
    const e = await pupil(b.id);
    await close(b, ago(2), 100000); // 1,000.00 more than the books know of
    const r = await paid(e, 1260, ago(2));
    expect(await last(b)).toMatchObject({
      late: true,
      lines: { cash: 260, cash_over_short: 1000, fees: -1200, vat_owed: -60 },
    });
    expect(await balance(b, "cash")).toBe(1260);
    expect(await cancel(r.paymentId)).toMatchObject({ ok: true });
    expect(await balance(b, "cash")).toBe(1000);
    expect(await balance(b, "cash_over_short")).toBe(-1000);
  });

  it("cash taken in the evening, after the count, is not set against that day's surplus", async () => {
    const b = await school("EVENING");
    await close(b, TODAY, 5000);
    await paid(await pupil(b.id), 1260, TODAY);
    expect(await last(b)).toMatchObject({ late: true, lines: { cash: 1260, fees: -1200, vat_owed: -60 } });
    expect(await balance(b, "cash_over_short")).toBe(-50);
  });

  it("a wrong receipt of a day that closed short clears the shortage when it is cancelled", async () => {
    const b = await school("SHORT");
    const r = await paid(await pupil(b.id), 1050, ago(2));
    await close(b, ago(2), -105000); // the money was never there
    expect(await balance(b, "cash")).toBe(0);
    expect(await cancel(r.paymentId)).toMatchObject({ ok: true });
    expect(await balance(b, "cash")).toBe(0);
    expect(await balance(b, "cash_over_short")).toBe(0);
    expect(await balance(b, "fees")).toBe(0);
  });

  it("a cancelled receipt whose cash was chosen later leaves the shortage of its own day alone", async () => {
    const b = await school("CHOSEN");
    await paid(await pupil(b.id), 105, ago(2));
    const r = await paid(await pupil(b.id), 1050, ago(2), "other");
    await close(b, ago(2), -5000);
    const [{ item }] = await db()
      .select({ item: bookItem.id })
      .from(bookItem)
      .where(eq(bookItem.paymentId, r.paymentId));
    const choice = { institutionId: b.id, item, account: b.account.cash };
    expect(await chooseAccount(SUPER, choice, TODAY)).toEqual({ ok: true });
    expect(await balance(b, "cash")).toBe(1105);
    expect(await cancel(r.paymentId)).toMatchObject({ ok: true });
    expect(await balance(b, "cash")).toBe(55);
    expect(await balance(b, "cash_over_short")).toBe(50);
  });

  it("the books of one institution know nothing of the other's", async () => {
    const [mine, other] = [await school("MINE"), await school("OTHER", null)];
    await paid(await pupil(other.id), 105);
    expect(await entries(mine.id)).toEqual([]);
    expect(await entries(other.id)).toEqual([]);
  });
});
