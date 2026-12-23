import {
  checkoutOf,
  checkouts,
  cleanOnline,
  counts,
  event,
  nomod,
  NOW,
  online,
  openForMoney,
  receiptsMade,
  sound,
  webhook,
} from "./online";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { studentFees } from "@/lib/db/collection";
import { db } from "@/lib/db/client";
import { familyFees } from "@/lib/db/family/fees";
import { academicYear, document, documentPrint, institution, numberCounter, payment } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { useTransport } from "@/lib/email/mailer";
import { cancelInput, collectInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { cancelReceipt } from "@/lib/workflows/collection/money";
import { sendEmail } from "@/lib/workflows/email";
import { checkPayment, startPayment } from "@/lib/workflows/collection/online";
import { ADMIN, lowerTuition, SUPER } from "./books";
import { RLC, RZG, YEAR } from "./forms";
import { clearNumbers } from "./money";
import { portal, type Child } from "./family-portal";
import { authUserFor } from "./users";

// Stage 4 task 6.4: Nomod's answer. Every payment ends in receipts for exactly what was asked, or waits to be matched.
const TAG = `s4hook-${Date.now()}`;
const p = portal(TAG);
const DAY = "2027-10-25";
const office = authUserFor(SUPER, "super_admin");
let restore: () => Promise<void>;
let n = 0;

/** Two children of one family at Raiz Learning Centre, both owing their terms to date. */
async function family() {
  const email = `${++n}.${TAG}@example.com`;
  const aisha = await p.admit(email, { studentName: `Aisha ${TAG} ${n}` });
  const bilal = await p.admit(email, { studentName: `Bilal ${TAG} ${n}`, dob: "2016-06-06" });
  const userId = await p.signIn(aisha.familyId);
  return { aisha, bilal, user: { userId, familyId: aisha.familyId, email, name: null } };
}
type Family = Awaited<ReturnType<typeof family>>;

const owes = async (f: Family) => (await familyFees(f.user, DAY)).pending;
const fees = async (c: Child) => (await studentFees(office, c.enrolmentId, DAY))!;

/** Everything pending, asked for online: the payment's id and the amount as Nomod writes it. */
async function ask(f: Family) {
  const amount = await owes(f);
  const r = await startPayment({ family: f.user }, { institutionId: RLC, what: "all", amount }, (id) => ({
    success: `https://example.test/${id}`,
    failure: "https://example.test/failed",
    cancelled: "https://example.test/cancelled",
  }));
  if (!r.ok) throw new Error(r.code);
  return { id: checkouts.at(-1)!.body.reference_id, amount, total: `${amount}.000` };
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  restore = await openForMoney();
  await clearNumbers(RLC);
});
beforeEach(() => vi.setSystemTime(NOW));
afterAll(async () => {
  await cleanOnline();
  await p.cleanup();
  await restore();
  await clearNumbers(RLC);
  vi.useRealTimers();
});

describe("a payment Nomod reports as paid", () => {
  it("two children: a receipt each with numbers in order, the oldest term first, in the books, by nobody", async () => {
    const f = await family();
    const [a, b] = [await fees(f.aisha), await fees(f.bilal)];
    const asked = await ask(f);
    expect(await online(asked.id)).toMatchObject({ status: "waiting", amountFils: asked.amount * 100 });
    const before = await counts();
    expect(await webhook(event(asked.total, asked.id, { charge: `ch_${TAG}1` }))).toBe(200);

    expect(await online(asked.id)).toMatchObject({
      status: "paid",
      paidFils: asked.amount * 100,
      feeFils: 858,
      chargeId: `ch_${TAG}1`,
      why: null,
    });
    const made = await receiptsMade(asked.id);
    expect(made.map((x) => x.amount)).toEqual(expect.arrayContaining([a.year.dueNow, b.year.dueNow]));
    expect(made).toHaveLength(2);
    const numbers = made.map((x) => Number(x.receiptNo.split("-").at(-1)));
    expect(numbers[1]).toBe(numbers[0]! + 1);
    for (const x of made)
      expect(x).toMatchObject({ createdBy: null, mode: "nomod", reference: `ch_${TAG}1`, receivedOn: DAY });
    expect((await fees(f.aisha)).terms.map((t) => t.paid)).toEqual([a.terms[0]!.total, a.terms[1]!.total, 0]);
    expect(await owes(f)).toBe(0);

    // the books: one entry a receipt, in Nomod waiting, saved by nobody
    const entries = await db().execute<{ kind: string; by: string | null; key: string; fils: number }>(sql`
      select e.kind, e.created_by as by, a.key, l.amount_fils::int as fils from book_entry e
      join book_line l on l.entry_id = e.id join book_account a on a.id = l.account_id
      where e.payment_id in (${made[0]!.id}, ${made[1]!.id}) and a.key = 'nomod_waiting'`);
    expect(entries.map((e) => [e.kind, e.by])).toEqual([
      ["fee", null],
      ["fee", null],
    ]);
    expect(entries.reduce((sum, e) => sum + e.fils, 0)).toBe(asked.amount * 100);
    expect((await counts()).books).toBe(before.books + 2);
    // no payer's detail is kept anywhere
    const [kept] = await db().execute<{ n: number }>(
      sql`select count(*)::int as n from change_log where new::text like '%never-kept%'`,
    );
    expect(kept!.n).toBe(0);
    await sound();
  });

  it("is taken once: the same event again, two at once, and the same charge under another event id", async () => {
    const f = await family();
    const asked = await ask(f);
    const paid = event(asked.total, asked.id);
    expect(await Promise.all([webhook(paid), webhook(paid)])).toEqual([200, 200]);
    expect(await receiptsMade(asked.id)).toHaveLength(2);
    const after = await counts();
    expect(await webhook(paid)).toBe(200);
    expect(await counts()).toEqual(after);
    expect(await webhook({ ...paid, event_id: `evt_again_${TAG}` })).toBe(200);
    expect(await counts()).toEqual({ ...after, events: after.events + 1 });
    // the same charge written as a uuid and hex without the prefix is still that charge
    const id = paid.data.id.slice(3);
    const dashed = `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
    expect(await webhook(event(asked.total, null, { charge: dashed }))).toBe(200);
    expect(await counts()).toEqual({ ...after, events: after.events + 2 });
    await sound();
  });

  it("two events of one charge at once, with no reference, wait to be matched once", async () => {
    const before = await counts();
    const charge = `ch_race${Date.now()}`;
    expect(await Promise.all([webhook(event("500.000", null, { charge })), webhook(event("500.000", null, { charge }))]))
      .toEqual([200, 200]); // prettier-ignore
    expect(await counts()).toEqual({ ...before, online: before.online + 1, events: before.events + 2 });
  });

  it("webhook and return page at once: collected once", async () => {
    const f = await family();
    const asked = await ask(f);
    const c = checkoutOf(asked.id);
    const charge = `ch_${TAG}3`;
    Object.assign(c, { status: "paid", charges: [{ id: charge, amount: asked.amount, status: "succeeded" }] });
    await Promise.all([webhook(event(asked.total, asked.id, { charge })), checkPayment(asked.id)]);
    expect(await receiptsMade(asked.id)).toHaveLength(2);
    expect(await online(asked.id)).toMatchObject({ status: "paid", feeFils: 858 });
    await sound();
  });

  it("the page settles first; the late event fills in the fee and makes nothing new", async () => {
    const f = await family();
    const asked = await ask(f);
    expect(await checkPayment(asked.id)).toEqual([]); // not paid yet
    const charge = `ch_${TAG}4`;
    Object.assign(checkoutOf(asked.id), {
      status: "paid",
      charges: [{ id: charge, amount: asked.amount, status: "x" }],
    });
    expect(await checkPayment(asked.id)).toHaveLength(2);
    expect(await online(asked.id)).toMatchObject({ status: "paid", feeFils: null, chargeId: charge });
    const settled = await counts();
    expect(await webhook(event(asked.total, asked.id, { charge }))).toBe(200);
    expect(await online(asked.id)).toMatchObject({ feeFils: 858 });
    expect(await counts()).toEqual({ ...settled, events: settled.events + 1 });
    // once settled, the page asks Nomod nothing
    const calls = nomod.calls;
    expect(await checkPayment(asked.id)).toEqual([]);
    expect(nomod.calls).toBe(calls);
    await sound();
  });

  it("a second charge on a paid payment is money of its own: it waits to be matched", async () => {
    const f = await family();
    const asked = await ask(f);
    await webhook(event(asked.total, asked.id));
    const paid = await counts();
    const again = `ch_second${TAG}`;
    expect(await webhook(event(asked.total, asked.id, { charge: again }))).toBe(200);
    expect(await counts()).toEqual({ ...paid, online: paid.online + 1, events: paid.events + 1 });
    const [row] = await db().execute<{ status: string; why: string; source: string }>(
      sql`select status, why, source from online_payment where charge_id = ${again}`,
    );
    expect(row).toEqual({ status: "to_match", why: "twice", source: "elsewhere" });
    await sound();
  });
});

describe("what cannot be placed goes, whole, to Payments to match", () => {
  const unplaced = async (asked: { id: string }, why: string, paidFils: number) => {
    expect(await online(asked.id)).toMatchObject({ status: "to_match", why, paidFils });
    expect(await receiptsMade(asked.id)).toEqual([]);
    await sound();
  };

  it("paid at the counter meanwhile: nothing is split by guess", async () => {
    const f = await family();
    const asked = await ask(f);
    const counter = await collectPayment(
      ADMIN,
      collectInput.parse({ enrolmentId: f.aisha.enrolmentId, amount: 100, mode: "cash", receivedOn: DAY }),
      DAY,
      NOW,
    );
    expect(counter.ok).toBe(true);
    const before = await counts();
    expect(await webhook(event(asked.total, asked.id))).toBe(200);
    await unplaced(asked, "above_pending", asked.amount * 100);
    expect(await counts()).toEqual({ ...before, events: before.events + 1 });
  });

  it("the fee lowered meanwhile", async () => {
    const f = await family();
    const asked = await ask(f);
    await lowerTuition(f.bilal.enrolmentId, 100);
    await webhook(event(asked.total, asked.id));
    await unplaced(asked, "above_pending", asked.amount * 100);
  });

  it("a child withdrawn meanwhile", async () => {
    const f = await family();
    const asked = await ask(f);
    await p.withdraw(f.bilal, "2027-04-30");
    await webhook(event(asked.total, asked.id));
    await unplaced(asked, "above_pending", asked.amount * 100);
  });

  it("two checkouts of one family, both paid: the second waits", async () => {
    const f = await family();
    const [one, two] = [await ask(f), await ask(f)];
    await webhook(event(one.total, one.id));
    await webhook(event(two.total, two.id));
    expect(await online(one.id)).toMatchObject({ status: "paid" });
    await unplaced(two, "above_pending", two.amount * 100);
  });

  it("an amount that is not the one asked", async () => {
    const f = await family();
    const asked = await ask(f);
    await webhook(event("1800.500", asked.id));
    await unplaced(asked, "amount", 180050);
    const usd = await ask(f);
    await webhook(event(usd.total, usd.id, { currency: "USD" }));
    await unplaced(usd, "amount", usd.amount * 100);
  });

  it("no TRN: not ready, and nothing numbered", async () => {
    const f = await family();
    const asked = await ask(f);
    await withActor(SUPER, "test", (tx) => tx.update(institution).set({ trn: null }).where(eq(institution.id, RLC)));
    const before = await counts();
    await webhook(event(asked.total, asked.id));
    await withActor(SUPER, "test", (tx) =>
      tx.update(institution).set({ trn: "100000000000003" }).where(eq(institution.id, RLC)),
    );
    await unplaced(asked, "not_ready", asked.amount * 100);
    expect(await counts()).toEqual({ ...before, events: before.events + 1 });
  });

  it("a receipt number that cannot be printed for the second child: the first child's receipt is taken back too", async () => {
    const f = await family();
    const asked = await ask(f);
    const [was] = await db()
      .select({ f: institution.receiptNoFormat })
      .from(institution)
      .where(eq(institution.id, RLC));
    const [year] = await db().select({ start: academicYear.receiptStart }).from(academicYear).where(eq(academicYear.id, YEAR)); // prettier-ignore
    const set = (format: string, receiptStart: number) =>
      withActor(SUPER, "test", async (tx) => {
        await tx.update(institution).set({ receiptNoFormat: format }).where(eq(institution.id, RLC));
        await tx.update(academicYear).set({ receiptStart }).where(eq(academicYear.id, YEAR));
      });
    // the counter never goes down (trigger), so it is lifted out with the triggers off and put back as it was
    const counters = await db().select().from(numberCounter).where(eq(numberCounter.institutionId, RLC));
    const counterAt = (rows: typeof counters) =>
      db().transaction(async (tx) => {
        await tx.execute(sql`set local session_replication_role = replica`);
        await tx.delete(numberCounter).where(eq(numberCounter.institutionId, RLC));
        if (rows.length) await tx.insert(numberCounter).values(rows);
      });
    try {
      await counterAt([]);
      await set(`${"A".repeat(29)}{T}{YYYY}{N}`, 999999); // 40 characters at 999999, 41 at the next
      const before = await counts();
      await webhook(event(asked.total, asked.id));
      await unplaced(asked, "not_ready", asked.amount * 100);
      expect(await counts()).toEqual({ ...before, events: before.events + 1 });
    } finally {
      await set(was!.f, year!.start);
      await counterAt(counters);
    }
  });

  it("a link made in Nomod itself, and another institution's reference", async () => {
    const before = await counts();
    expect(await webhook(event("500.000", null, { charge: `ch_${TAG}else` }))).toBe(200);
    const [row] = await db().execute<Record<string, unknown>>(
      sql`select status, why, source, family_id, amount_fils from online_payment where charge_id = ${`ch_${TAG}else`}`,
    );
    expect(row).toEqual({
      status: "to_match",
      why: "not_ours",
      source: "elsewhere",
      family_id: null,
      amount_fils: 50000,
    });
    const f = await family();
    const asked = await ask(f);
    await webhook(event(asked.total, asked.id), { to: "rzg" });
    expect(await online(asked.id)).toMatchObject({ status: "waiting" });
    const [theirs] = await db().execute<{ n: number }>(
      sql`select count(*)::int as n from online_payment where institution_id = ${RZG} and why = 'not_ours'`,
    );
    expect(theirs!.n).toBe(1);
    expect((await counts()).payments).toBe(before.payments);
  });
});

describe("what the webhook refuses", () => {
  it("a wrong or another institution's signature, an institution without keys, another type: nothing is written", async () => {
    const f = await family();
    const asked = await ask(f);
    const before = await counts();
    expect(await webhook(event(asked.total, asked.id), { as: "RZG" })).toBe(400);
    expect(await webhook(event(asked.total, asked.id), { to: "abc", as: "RLC" })).toBe(404);
    expect(await webhook({ ...event(asked.total, asked.id), type: "charge.failed" })).toBe(200);
    expect(await webhook(null, { raw: "x".repeat(70_000) })).toBe(413);
    expect(await counts()).toEqual(before);
  });
  it("an event it cannot read is answered 500, so Nomod sends it again, and nothing is written", async () => {
    const before = await counts();
    expect(await webhook(event("250.001", null))).toBe(500);
    expect(await webhook(null, { raw: "not json" })).toBe(500);
    expect(await counts()).toEqual(before);
  });
});

describe("the online receipt", () => {
  it("is mailed by nobody, as its original, and cancels as a counter one does", async () => {
    const sent: string[] = [];
    useTransport({ sendMail: async (m) => void sent.push((m as { to: string }).to) });
    try {
      const f = await family();
      const asked = await ask(f);
      await webhook(event(asked.total, asked.id));
      const [made] = await receiptsMade(asked.id);
      const [d] = await db().select().from(document).where(eq(document.paymentId, made!.id));
      expect((await sendEmail({ kind: "receipt", documentIds: [d!.id] }, null)).state).toBe("sent");
      expect(sent).toEqual([f.user.email]);
      expect(await db().select().from(documentPrint).where(eq(documentPrint.documentId, d!.id))).toMatchObject([
        { via: "email", printedBy: null, familyId: null },
      ]);
      // a counter receipt is still a member of staff's to send
      const counter = await collectPayment(
        ADMIN,
        collectInput.parse({ enrolmentId: f.bilal.enrolmentId, amount: 1, mode: "cash", receivedOn: DAY }),
        DAY,
        NOW,
      );
      if (!counter.ok) throw new Error(counter.code);
      await expect(sendEmail({ kind: "receipt", documentIds: [counter.documentId] }, null)).rejects.toThrow(
        "a member of staff",
      );
      vi.useRealTimers(); // the database dates a cancel
      const [now] = await db().select().from(payment).where(eq(payment.id, made!.id));
      const r = await cancelReceipt(ADMIN, cancelInput.parse({ paymentId: now!.id, reason: "Fictional mistake" }), DAY);
      expect(r.ok).toBe(true);
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(NOW);
      await sound();
    } finally {
      useTransport(null);
    }
  });
});
