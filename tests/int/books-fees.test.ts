import "./setup";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthUser } from "@/lib/authz";
import { nextDay } from "@/lib/books/dates";
import { ACCOUNT_KEYS, cashDifference, settle, type Line } from "@/lib/books/rules";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { bookAccount, bookItem, dayClose } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { cancelInput, collectInput, refundInput } from "@/lib/validators/collection";
import { postEntry } from "@/lib/workflows/books/post";
import { startBooks } from "@/lib/workflows/books/start";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { cancelReceipt, refundOverpaid } from "@/lib/workflows/collection/money";
import { cleanBooks, lowerTuition, pupil, SUPER, testBooks, type TestBooks } from "./books";
import { rolesFor } from "./users";

// M17 task 3: Fee collection's money reaches the books by itself, from the go-live date on. Dates count back from the
// machine's, since a cancel is dated by the database's clock.
const ADMIN: AuthUser = { id: SUPER, ...rolesFor("super_admin", []), isActive: true, institutionIds: [] };
const TODAY = today();
const ago = (days: number) => new Date(Date.parse(TODAY) - days * 86_400_000).toISOString().slice(0, 10);
const GO_LIVE = ago(30);

const made: string[] = [];
async function school(name: string, goLive: string | null = GO_LIVE): Promise<TestBooks> {
  const b = await testBooks(name, goLive);
  made.push(b.id);
  return b;
}
afterAll(() => cleanBooks(made));

const pay = (enrolmentId: string, amount: number, receivedOn = TODAY, mode = "cash") =>
  collectPayment(
    ADMIN,
    collectInput.parse({ enrolmentId, amount, mode, reference: mode === "cash" ? "" : "REF-1", receivedOn }),
    TODAY,
  );
async function paid(...args: Parameters<typeof pay>) {
  const r = await pay(...args);
  if (!r.ok) throw new Error(r.code);
  return r;
}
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
type Row = { kind: string; day: string; late: boolean; lines: Record<string, number> };
/** Every entry of the institution in the order it counts, its lines in AED by account key or name. */
async function entries(institutionId: string): Promise<Row[]> {
  return db().execute<Row>(sql`
    select e.kind, e.entry_date::text as day, e.late, jsonb_object_agg(coalesce(a.key, a.name), l.aed) as lines
    from book_entry e
      join (select entry_id, account_id, sum(amount_fils) / 100.0 as aed from book_line group by 1, 2) l on l.entry_id = e.id
      join book_account a on a.id = l.account_id
    where e.institution_id = ${institutionId} group by e.id order by e.entry_date, e.created_at, e.kind`);
}
const last = async (b: TestBooks) => (await entries(b.id)).at(-1);
const balance = async (b: TestBooks, key: string) =>
  Number(
    (
      await db().execute<{ aed: string | null }>(
        sql`select sum(amount_fils) / 100.0 as aed from book_line where account_id = ${b.account[key]}`,
      )
    )[0].aed ?? 0,
  );
const close = (b: TestBooks, day: string, difference = 0) =>
  withActor(SUPER, "test", async (tx) => {
    if (difference)
      await postEntry(
        tx,
        { institutionId: b.id, kind: "cash_difference", entryDate: day, what: "Cash difference", createdBy: SUPER },
        cashDifference({ key: "cash" }, difference, `Cash difference, ${day}`),
      );
    await tx.insert(dayClose).values({ institutionId: b.id, day, closedBy: SUPER });
  });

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
    await lowerTuition(e, 3000); // 1,000 a term: Term 1 is overpaid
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

  it("money received before the books started stays out, its later cancel too", async () => {
    const b = await school("OLD");
    const r = await paid(await pupil(b.id), 1050, ago(31));
    expect(await cancel(r.paymentId)).toMatchObject({ ok: true });
    expect(await entries(b.id)).toEqual([]);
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

  it("the books of one institution know nothing of the other's", async () => {
    const [mine, other] = [await school("MINE"), await school("OTHER", null)];
    await paid(await pupil(other.id), 105);
    expect(await entries(mine.id)).toEqual([]);
    expect(await entries(other.id)).toEqual([]);
  });
});
