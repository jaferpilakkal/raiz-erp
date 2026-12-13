import "./setup";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { settle } from "@/lib/books/rules";
import { owedFor } from "@/lib/db/collection";
import { db } from "@/lib/db/client";
import { bookAccount, bookItem } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { cancelInput, refundInput, refundRequestInput } from "@/lib/validators/collection";
import { postEntry } from "@/lib/workflows/books/post";
import { cancelReceipt, carryOverpaid, refundOverpaid, requestRefund } from "@/lib/workflows/collection/money";
import { ADMIN, ago, balance, cleanBooks, entries, lowerTuition, paid, pay, pupil, SUPER, testBooks, TODAY, type TestBooks } from "./books"; // prettier-ignore

// M17 task 5, Cheque mode (decision 7): a cheque waits in the books until it clears, and until then its money stays
// where it was paid, so that a bounced cheque's receipt can always be cancelled.
const made: string[] = [];
afterAll(() => cleanBooks(made));
const school = async (name: string, goLive: string | null) => {
  const b = await testBooks(name, goLive);
  made.push(b.id);
  return b;
};
const carry = (enrolmentId: string, term: 1 | 2, amount: number) => carryOverpaid(ADMIN, { enrolmentId, term, amount });
const refund = (enrolmentId: string, term: number, amount: number) =>
  refundOverpaid(
    ADMIN,
    refundInput(TODAY).parse({ enrolmentId, term, amount, refundedOn: TODAY, mode: "cash", reference: "", reason: "Left" }), // prettier-ignore
    TODAY,
  );
const request = (enrolmentId: string, term: number, amount: number) =>
  requestRefund(ADMIN, refundRequestInput.parse({ enrolmentId, term, amount, reason: "Left" }));
const waiting = { ok: false, code: "cheque_waiting" };

let b: TestBooks;
let bank: string;
/** The cheque reaches the bank, as Settle does on A5. */
const clear = async (paymentId: string, fils: number) => {
  const [{ item }] = await db()
    .select({ item: bookItem.id })
    .from(bookItem)
    .where(and(eq(bookItem.paymentId, paymentId), eq(bookItem.accountId, b.account.cheque_waiting)));
  await withActor(SUPER, "test", (tx) =>
    postEntry(
      tx,
      { institutionId: b.id, kind: "settle", entryDate: TODAY, what: "Cheque cleared", createdBy: SUPER },
      settle([{ item, fils }], fils, { account: bank })!,
    ),
  );
};
beforeAll(async () => {
  b = await school("CHQ", ago(10));
  [{ id: bank }] = await withActor(SUPER, "test", (tx) =>
    tx
      .insert(bookAccount)
      .values({ institutionId: b.id, type: "bank", name: "Example Bank" })
      .returning({ id: bookAccount.id }),
  );
});

it("a cheque is taken only where the books have started, from that day on", async () => {
  const none = await pupil((await school("CHQN", null)).id);
  expect(await pay(none, 1000, TODAY, "cheque")).toEqual({ ok: false, code: "no_cheques" });
  const e = await pupil(b.id);
  expect(await pay(e, 1000, ago(11), "cheque")).toEqual({ ok: false, code: "no_cheques" });
  await paid(e, 2100, ago(10), "cheque");
  expect((await entries(b.id)).at(-1)).toMatchObject({
    kind: "fee",
    lines: { cheque_waiting: 2100, fees: -2000, vat_owed: -100 },
  });
});

describe("money from a cheque that has not cleared", () => {
  it("is not carried or refunded until the cheque is settled", async () => {
    const e = await pupil(b.id);
    const p = await paid(e, 3000, TODAY, "cheque");
    await lowerTuition(e, 6000); // 2,000 a term: Term 1 has 1,000 too much, all of it the cheque's
    expect(await carry(e, 1, 1000)).toEqual(waiting);
    expect(await refund(e, 1, 1)).toEqual(waiting);
    expect(await request(e, 1, 1)).toEqual(waiting);
    await clear(p.paymentId, 300000);
    expect(await refund(e, 1, 400)).toMatchObject({ ok: true });
    expect(await carry(e, 1, 600)).toMatchObject({ ok: true, amount: 600 });
  });
  it("leaves the money beside it free", async () => {
    const e = await pupil(b.id);
    await paid(e, 2000);
    await paid(e, 1000, TODAY, "cheque");
    await lowerTuition(e, 4500); // 1,500 a term: 1,500 too much, 1,000 of it waits
    expect(await refund(e, 1, 501)).toEqual(waiting);
    expect(await refund(e, 1, 500)).toMatchObject({ ok: true });
    expect(await carry(e, 1, 1000)).toEqual(waiting);
  });
});

it("a bounced cheque's receipt is cancelled and the fee is owed again", async () => {
  const e = await pupil(b.id);
  const before = await balance(b, "cheque_waiting");
  const p = await paid(e, 3000, TODAY, "cheque");
  await lowerTuition(e, 6000);
  expect(await carry(e, 1, 1000)).toEqual(waiting);
  const cancel = cancelInput.parse({ paymentId: p.paymentId, reason: "The cheque bounced" });
  expect(await cancelReceipt(ADMIN, cancel, TODAY)).toMatchObject({ ok: true });
  expect(await balance(b, "cheque_waiting")).toBe(before);
  expect((await owedFor(ADMIN, e, TODAY))!.terms[0].owed).toBe(2000);
});
