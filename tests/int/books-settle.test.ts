import "./setup";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { isLate } from "@/lib/books/waiting";
import { transactions } from "@/lib/db/books/sheet";
import { pendingOf, settledPayments } from "@/lib/db/books/waiting";
import { db } from "@/lib/db/client";
import { bookAccount, division, enrolment } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { cancelInput } from "@/lib/validators/collection";
import { cancelReceipt } from "@/lib/workflows/collection/money";
import {
  ADMIN,
  ago,
  balance,
  cleanBooks,
  entries,
  paid,
  pupil,
  SUPER,
  TODAY,
  testBooks,
  type TestBooks,
} from "./books";
import { authUserFor } from "./users";

// M17 task 10, Pending settlement (A5): payments taken in Fee collection, settled into the bank through the real actions.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { saveItemNoteAction, settlePayoutAction } = await import("@/lib/actions/books");

const GO_LIVE = ago(20);
let a: TestBooks;
let b: TestBooks;
let bank = "";
let child = "";
let other = "";

type Action = typeof settlePayoutAction;
const send = async (action: Action, fields: Record<string, string>, books = a) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  const r = await action(books.id, undefined, f);
  return r.ok ? "ok" : r.error.code;
};
const now = () => pendingOf(db(), a.id);
const ticks = async (...nos: string[]) =>
  Object.fromEntries((await now()).waiting.filter((w) => nos.includes(w.no)).map((w) => [`item.${w.item}`, "on"]));
const settle = (kind: string, arrived: string, covers: Record<string, string>, more: Record<string, string> = {}) =>
  send(settlePayoutAction, { kind, date: TODAY, into: bank, arrived, ...covers, ...more });
const last = async () => (await entries(a.id)).filter((e) => e.kind === "settle").at(-1)?.lines;
let no: Record<string, string>;
/** What the last settlement covered, as Entries lists it. */
const covered = async () => {
  const [{ id }] = await db().execute<{ id: string }>(
    sql`select id from book_entry where institution_id = ${a.id} and kind = 'settle' order by created_at desc limit 1`,
  );
  return settledPayments(db(), id);
};
/** Gives the pupil a class. */
const inClass = (id: string, name: string) =>
  withActor(SUPER, "test", async (tx) => {
    const [e] = await tx.select().from(enrolment).where(eq(enrolment.id, id));
    const { institutionId, academicYearId, programId, gradeId } = e;
    const [d] = await tx
      .insert(division)
      .values({ institutionId, academicYearId, programId, gradeId, name, capacity: 20 })
      .returning({ id: division.id });
    await tx.update(enrolment).set({ divisionId: d.id, status: "enrolled" }).where(eq(enrolment.id, id));
  });

beforeAll(async () => {
  a = await testBooks("BKW", GO_LIVE);
  b = await testBooks("BKX", GO_LIVE);
  session.user = authUserFor(SUPER, "accountant", a.id);
  [child, other] = [await pupil(a.id, "Aisha Example"), await pupil(a.id, "Omar Sample")];
  await inClass(child, "A");
  const [row] = await withActor(SUPER, "test", (tx) =>
    tx
      .insert(bookAccount)
      .values({ institutionId: a.id, type: "bank", name: "Example Bank" })
      .returning({ id: bookAccount.id }),
  );
  bank = row.id;
  const take = async (amount: number, daysAgo: number, mode: string, who = child) =>
    (await paid(who, amount, ago(daysAgo), mode)).receiptNo;
  no = {
    nomod: await take(2100, 9, "nomod"),
    cheque: await take(1050, 7, "cheque"),
    card1: await take(2100, 3, "pos"),
    card2: await take(2100, 3, "pos", other),
    card3: await take(1050, 1, "pos", other),
    card4: await take(525, 1, "pos"),
  };
}, 60_000);
afterAll(() => cleanBooks([a.id, b.id]));

describe("Pending settlement (A5)", () => {
  it("lists every payment that is not in the bank by name, the oldest first", async () => {
    const { waiting, into, toCheck } = await now();
    const aisha = { student: "Aisha Example", className: "Grade 7 A" };
    const omar = { student: "Omar Sample", className: "Grade 7" };
    expect(waiting).toMatchObject([
      { day: ago(9), no: no.nomod, key: "nomod_waiting", ...aisha, fils: 2100_00 },
      { day: ago(7), no: no.cheque, key: "cheque_waiting", reference: "REF-1", ...aisha, fils: 1050_00 },
      { day: ago(3), no: no.card1, key: "card_waiting", ...aisha, fils: 2100_00 },
      { day: ago(3), no: no.card2, ...omar, fils: 2100_00 },
      { day: ago(1), no: no.card3, ...omar, fils: 1050_00 },
      { day: ago(1), no: no.card4, ...aisha, fils: 525_00 },
    ]);
    expect(waiting.filter((w) => isLate(w, TODAY)).map((w) => w.no)).toEqual([no.nomod]);
    expect(into).toEqual([{ value: bank, label: "Example Bank" }]);
    expect(toCheck).toEqual([]);
  });

  it("refuses more than the payments come to, and books the gap as the provider's fee", async () => {
    const both = await ticks(no.card1, no.card2);
    expect(await settle("card_waiting", "", both)).toBe("invalid");
    expect(await settle("card_waiting", "4,200.01", both)).toBe("too_much");
    expect(await settle("card_waiting", "4,137.00", both, { date: ago(4) })).toBe("before_paid");
    expect(await settle("nomod_waiting", "100", both)).toBe("settled"); // another kind's payments
    expect(await settle("card_waiting", "4,137.00", both)).toBe("ok");
    expect(await last()).toEqual({ "Example Bank": 4137, card_fees: 63, card_waiting: -4200 });
    expect(await settle("card_waiting", "4,137.00", both)).toBe("settled"); // sent twice
    expect(await balance(a, "card_waiting")).toBe(1575);
    // its line on the day's list opens it (design §5.6)
    const day = await transactions(db(), { id: a.id, name: "BKW", goLive: GO_LIVE, yearMonth: 4 }, TODAY);
    expect(day.find((t) => t.type === "Settlement")).toMatchObject({ opens: true });
    // what it covered stays in Entries
    expect(await covered()).toMatchObject([
      { day: ago(3), no: no.card1, student: "Aisha Example", className: "Grade 7 A", fils: 2100_00 },
      { day: ago(3), no: no.card2, student: "Omar Sample", className: "Grade 7", fils: 2100_00 },
    ]);
  });

  it("settles a cheque in full, whatever amount is sent", async () => {
    expect(await settle("cheque_waiting", "", {})).toBe("invalid");
    expect(await settle("cheque_waiting", "1,000", await ticks(no.cheque))).toBe("ok");
    expect(await last()).toEqual({ "Example Bank": 1050, cheque_waiting: -1050 });
  });

  it("takes back, from the next payout, a payment cancelled after it was settled", async () => {
    const [{ id }] = await db().execute<{ id: string }>(
      sql`select id from payment where receipt_no = ${no.card1} and institution_id = ${a.id}`,
    );
    const cancel = cancelInput.parse({ paymentId: id, reason: "Paid twice" });
    expect((await cancelReceipt(ADMIN, cancel, TODAY)).ok).toBe(true);
    const back = (await now()).waiting.find((w) => w.fils < 0);
    expect(back).toMatchObject({ no: no.card1, student: "Aisha Example", className: "Grade 7 A", fils: -2100_00 });
    // what the two payments still waiting come to is less than that, so it waits for the next
    const all = (w: { item: string }[]) => Object.fromEntries(w.map(({ item }) => [`item.${item}`, "on"]));
    const { waiting } = await now();
    const cards = waiting.filter((w) => w.key === "card_waiting");
    expect(await settle("card_waiting", "1", all(cards))).toBe("too_much");
    const { receiptNo } = await paid(other, 3000, TODAY, "pos");
    const covers = { ...all(cards.filter((w) => w.fils < 0)), ...(await ticks(receiptNo)) };
    expect(await settle("card_waiting", "890", covers)).toBe("ok");
    expect(await last()).toEqual({ "Example Bank": 890, card_fees: 10, card_waiting: -900 });
    expect((await covered()).map((w) => [w.no, w.fils])).toEqual(
      expect.arrayContaining([
        [no.card1, -2100_00],
        [receiptNo, 3000_00],
      ]),
    );
  });

  it("keeps a settlement that matches nothing in Unmatched, and settles payments with it later", async () => {
    expect(await settle("nomod_waiting", "2,050", {})).toBe("no_note");
    expect(await settle("nomod_waiting", "2,050", {}, { note: "Asked Nomod support" })).toBe("ok");
    expect(await last()).toEqual({ "Example Bank": 2050, to_check: -2050 });
    expect(await covered()).toEqual([]);
    const [item] = (await now()).toCheck;
    expect([item.what, item.note, item.fils]).toEqual(["Nomod settlement", "Asked Nomod support", -2050_00]);
    expect(await send(saveItemNoteAction, { item: item.item, note: "It is the payment of last week" })).toBe("ok");
    expect((await now()).toCheck[0].note).toBe("It is the payment of last week");

    const covers = await ticks(no.nomod);
    expect(await settle("nomod_waiting", "2,060", covers, { into: item.item })).toBe("books_item_passed");
    expect(await settle("nomod_waiting", "2,050", covers, { into: item.item })).toBe("ok");
    expect(await last()).toEqual({ to_check: 2050, card_fees: 50, nomod_waiting: -2100 });
    expect((await now()).toCheck).toEqual([]);
  });

  it("settles three of four payments ticked one by one: the gap is the charges of that day, the fourth stays", async () => {
    const day = ago(2);
    const sara = await pupil(a.id, "Sara Example");
    const nos: string[] = [];
    for (const amount of [1250, 1750, 2000, 1000]) nos.push((await paid(sara, amount, day, "nomod")).receiptNo);
    const three = await ticks(...nos.slice(0, 3));
    expect(await settle("nomod_waiting", "4,940.00", three, { date: ago(1) })).toBe("ok");
    expect((await entries(a.id)).filter((e) => e.kind === "settle" && e.day === ago(1)).map((e) => e.lines)).toEqual([
      { "Example Bank": 4940, card_fees: 60, nomod_waiting: -5000 },
    ]);
    expect((await covered()).map((w) => w.no)).toEqual(nos.slice(0, 3));
    const { waiting } = await now();
    expect(waiting.filter((w) => w.key === "nomod_waiting").map((w) => w.no)).toEqual([nos[3]]);
  });

  it("is for whoever may use these books, up to today", async () => {
    const covers = await ticks(no.card4);
    expect(await settle("card_waiting", "525", covers, { date: ago(-1) })).toBe("after_today");
    expect(await settle("card_waiting", "525", covers, { into: b.account.cash })).toBe("not_offered");
    const [waiting] = (await now()).waiting;
    expect(await send(saveItemNoteAction, { item: waiting.item, note: "Not in Unmatched" })).toBe("not_found");
    expect(await send(settlePayoutAction, { kind: "card_waiting", date: TODAY, into: bank, arrived: "1" }, b)).toBe(
      "out_of_scope",
    );
    session.user = authUserFor(SUPER, "admission_officer", a.id);
    expect(await settle("card_waiting", "525", covers)).toBe("out_of_scope");
  });
});
