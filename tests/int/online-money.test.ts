import {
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
import { matchesSeveral, paymentsToMatch } from "@/lib/db/online";
import { feeChangeNote, feePlan, institution, student } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { collectInput, discountInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { saveDiscount } from "@/lib/workflows/collection/fees";
import { matchAsked, matchPayment, startPayment, type PayWhat } from "@/lib/workflows/collection/online";
import { ADMIN, SUPER } from "./books";
import { OFFICER, RLC, RZG } from "./forms";
import { clearNumbers } from "./money";
import { portal, type Child } from "./family-portal";
import { authUserFor } from "./users";

// Stage 4 PR 6: what the money does when the figures, the records or the timing are not the easy ones.
const TAG = `s4money-${Date.now()}`;
const p = portal(TAG);
const DAY = "2027-10-25";
const office = authUserFor(SUPER, "super_admin");
const officer = authUserFor(OFFICER, "admission_officer", RLC);
let restore: () => Promise<void>;
let n = 0;

async function family(children = 1) {
  const email = `${++n}.${TAG}@example.com`;
  const made: Child[] = [];
  for (let i = 0; i < children; i++)
    made.push(await p.admit(email, { studentName: `Child ${TAG} ${n}-${i}`, dob: `201${5 + i}-06-06` }));
  const userId = await p.signIn(made[0]!.familyId);
  return { children: made, user: { userId, familyId: made[0]!.familyId, email, name: null } };
}
type Family = Awaited<ReturnType<typeof family>>;

const terms = async (c: Child) => (await studentFees(office, c.enrolmentId, DAY))!.terms;
const figures = async (f: Family, day = DAY) => (await familyFees(f.user, day)).tables[0]!.rows;
const figure = async (f: Family, what: PayWhat, day: string) =>
  (await figures(f, day)).reduce((s, r) => s + (what === "month" ? r.month : r.pending), 0);
async function ask(f: Family, what: PayWhat = "all", day = DAY) {
  const amount = await figure(f, what, day);
  const r = await startPayment({ family: f.user }, { institutionId: RLC, what, amount }, (id) => ({
    success: id,
    failure: id,
    cancelled: id,
  }));
  if (!r.ok) throw new Error(r.code);
  return { id: checkouts.at(-1)!.body.reference_id, amount, total: `${amount}.000` };
}
const counter = (c: Child, amount: number) =>
  collectPayment(
    ADMIN,
    collectInput.parse({ enrolmentId: c.enrolmentId, amount, mode: "cash", receivedOn: DAY }),
    DAY,
    NOW,
  );
const held = async (c: Child) => (await terms(c)).reduce((s, t) => s + t.paid, 0);
const setTrn = (trn: string | null) =>
  withActor(SUPER, "test", (tx) => tx.update(institution).set({ trn }).where(eq(institution.id, RLC)));

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  restore = await openForMoney();
  await clearNumbers(RLC);
}, 60_000);
beforeEach(() => {
  vi.setSystemTime(NOW);
  nomod.onCreate = null;
});
afterAll(async () => {
  await cleanOnline();
  await p.cleanup();
  await restore();
  await clearNumbers(RLC);
  vi.useRealTimers();
});

describe("what is asked can always be collected", () => {
  it("a term overpaid counts against the others: asked for what the year still owes, through to the receipt", async () => {
    const f = await family();
    const [child] = f.children as [Child];
    const [t1, t2, t3] = await terms(child);
    await p.pay(child, t1!.total + 300, 1);
    await p.pay(child, t3!.total, 3);
    const owing = t2!.total - 300;
    expect(await figures(f)).toMatchObject([{ pending: owing }]);
    expect((await figures(f))[0]!.month).toBeLessThanOrEqual(owing);
    const asked = await ask(f);
    expect(asked.amount).toBe(owing);
    await webhook(event(asked.total, asked.id));
    expect(await online(asked.id)).toMatchObject({ status: "paid" });
    expect(await receiptsMade(asked.id)).toMatchObject([{ amount: owing }]);
    await sound();
  });
});

describe('"This month" is compared with the month, "Everything pending" with pending', () => {
  it("the month paid at the counter meanwhile waits, though the term would still cover it", async () => {
    const f = await family();
    const asked = await ask(f, "month");
    expect(asked.amount).toBeLessThan(await figure(f, "all", DAY));
    expect((await counter(f.children[0]!, 100)).ok).toBe(true);
    await webhook(event(asked.total, asked.id));
    expect(await online(asked.id)).toMatchObject({ status: "to_match", why: "above_pending" });
  });

  it("a second checkout for the same month waits", async () => {
    const f = await family();
    const [one, two] = [await ask(f, "month"), await ask(f, "month")];
    await webhook(event(one.total, one.id));
    await webhook(event(two.total, two.id));
    expect(await online(one.id)).toMatchObject({ status: "paid" });
    expect(await online(two.id)).toMatchObject({ status: "to_match", why: "above_pending" });
  });

  it("asked on the last day of a month and paid on the first of the next still settles", async () => {
    const f = await family();
    vi.setSystemTime(new Date("2027-10-31T23:50:00+04:00"));
    const asked = await ask(f, "month", "2027-10-31");
    vi.setSystemTime(new Date("2027-11-01T00:10:00+04:00"));
    await webhook(event(asked.total, asked.id));
    expect(await online(asked.id)).toMatchObject({ status: "paid" });
    await sound();
  });
});

describe("what Payments to match says of a row (P12)", () => {
  const rowOf = async (id: string) => (await paymentsToMatch(officer)).find((r) => r.id === id)!;
  const childName = async (c: Child) =>
    (await db().select({ name: student.fullName }).from(student).where(eq(student.id, c.studentId)))[0]!.name;

  it("names each child with the terms asked for, and the counter payment taken since", async () => {
    const f = await family();
    const child = f.children[0]!;
    const [t1] = await terms(child);
    const asked = await ask(f); // both begun terms
    expect((await counter(child, 100)).ok).toBe(true);
    await webhook(event(asked.total, asked.id));
    const row = await rowOf(asked.id);
    expect(t1!.total).toBeGreaterThan(t1!.paid);
    expect(row.children).toEqual([`${await childName(child)}, Terms 1 and 2`]);
    expect(row.counterAt).toBeInstanceOf(Date);
  });

  it("names one term when the oldest alone was asked, and no counter payment taken before the asking", async () => {
    const f = await family();
    const child = f.children[0]!;
    const [t1] = await terms(child);
    expect((await counter(child, t1!.total - t1!.paid)).ok).toBe(true);
    const asked = await ask(f); // Term 2 is what is left of the pending
    await webhook(event("1.000", asked.id));
    const row = await rowOf(asked.id);
    expect(row.children).toEqual([`${await childName(child)}, Term 2`]);
    expect(row.counterAt).toBeNull();
  });

  it("leaves the term out where the year's fees changed since", async () => {
    const f = await family();
    const child = f.children[0]!;
    const asked = await ask(f);
    await withActor(
      SUPER,
      "test",
      (tx) =>
      tx.insert(feeChangeNote).values({ enrolmentId: child.enrolmentId, feePlanVersion: 9, summary: "x", createdBy: OFFICER }), // prettier-ignore
    );
    await webhook(event("1.000", asked.id));
    expect((await rowOf(asked.id)).children).toEqual([await childName(child)]);
  });

  it("shows the institution to who may see more than one", () => {
    expect(matchesSeveral(officer)).toBe(false);
    expect(matchesSeveral(office)).toBe(true);
    expect(matchesSeveral(authUserFor(OFFICER, "admission_officer", RLC, RZG))).toBe(true);
  });
});

describe('"For the children it was paid for"', () => {
  /** Two children's payment that waits for want of a TRN, the cause since put right. */
  async function waitingForTwo() {
    const f = await family(2);
    const asked = await ask(f);
    await setTrn(null);
    await webhook(event(asked.total, asked.id));
    await setTrn("100000000000003");
    expect(await online(asked.id)).toMatchObject({ status: "to_match", why: "not_ready" });
    return { f, asked };
  }

  it("places each child's part with a receipt, once", async () => {
    const { asked } = await waitingForTwo();
    const row = (await paymentsToMatch(officer)).find((r) => r.id === asked.id)!;
    expect(row.asked).toHaveLength(2);
    expect(row.asked!.reduce((s, a) => s + a.amount, 0)).toBe(asked.amount);
    const both = await Promise.all([matchAsked(officer, asked.id), matchAsked(officer, asked.id)]);
    expect(both.map((r) => (r.ok ? "ok" : r.code)).sort()).toEqual(["decided", "ok"]);
    expect(await receiptsMade(asked.id)).toHaveLength(2);
    expect(await online(asked.id)).toMatchObject({ status: "matched", decidedBy: OFFICER });
    await sound();
  });

  it("places nothing when one part no longer fits, and is the officer's of that institution alone", async () => {
    const { f, asked } = await waitingForTwo();
    for (const user of [
      authUserFor(OFFICER, "admission_officer", RZG),
      authUserFor(OFFICER, "academic_coordinator", RLC),
      authUserFor(OFFICER, "accountant", RLC),
    ])
      expect(await matchAsked(user, asked.id)).toEqual({ ok: false, code: "out_of_scope" });
    // the second child's whole year is paid meanwhile
    const second = f.children[1]!;
    const year = (await terms(second)).reduce((s, t) => s + t.total - t.paid, 0);
    expect((await counter(second, year)).ok).toBe(true);
    const before = await counts();
    expect(await matchAsked(officer, asked.id)).toEqual({ ok: false, code: "over_balance" });
    expect(await counts()).toEqual(before);
    expect(await online(asked.id)).toMatchObject({ status: "to_match" });
  });

  it("is not offered where what was paid is not what was asked, or one child was asked for", async () => {
    const [f, one] = [await family(2), await family()];
    const [other, single] = [await ask(f), await ask(one)];
    await webhook(event("100.000", other.id));
    await setTrn(null);
    await webhook(event(single.total, single.id));
    await setTrn("100000000000003");
    const rows = await paymentsToMatch(officer);
    expect(rows.filter((r) => r.id === other.id || r.id === single.id).map((r) => r.asked)).toEqual([null, null]);
    expect(await matchAsked(officer, other.id)).toEqual({ ok: false, code: "not_asked" });
  });
});

describe("another currency", () => {
  it("stays on the row, is rounded where it has three decimals, and is never given to a student", async () => {
    const f = await family();
    const asked = await ask(f);
    expect(await webhook(event(`${asked.amount}.000`, asked.id, { currency: "USD" }))).toBe(200);
    expect(await online(asked.id)).toMatchObject({ status: "to_match", why: "amount", currency: "USD" });
    expect(await matchPayment(officer, { id: asked.id, enrolmentId: f.children[0]!.enrolmentId })).toEqual({
      ok: false,
      code: "not_dirhams",
    });
    expect(await webhook(event("12.345", null, { currency: "KWD", charge: `ch_kwd${TAG}` }))).toBe(200);
    const [row] = await db().execute<{ currency: string; paid_fils: number }>(
      sql`select currency, paid_fils from online_payment where charge_id = ${`ch_kwd${TAG}`}`,
    );
    expect(row).toEqual({ currency: "KWD", paid_fils: 1235 });
  });
});

describe("faults and races", () => {
  it("a fault inside settling takes the event back too, and Nomod's next try settles", async () => {
    const f = await family();
    const asked = await ask(f);
    const paid = event(asked.total, asked.id);
    await db().execute(sql`create function test_break() returns trigger language plpgsql as
      $$ begin raise exception 'made-up fault'; end $$`);
    await db().execute(
      sql`create trigger test_break before insert on payment for each row execute function test_break()`,
    );
    const before = await counts();
    try {
      expect(await webhook(paid)).toBe(500);
      expect(await counts()).toEqual(before);
      expect(await online(asked.id)).toMatchObject({ status: "waiting" });
    } finally {
      await db().execute(sql`drop function test_break() cascade`);
    }
    expect(await webhook(paid)).toBe(200);
    expect(await online(asked.id)).toMatchObject({ status: "paid" });
    await sound();
  });

  it("a webhook before the checkout's id is saved settles, and the id is still saved", async () => {
    const f = await family();
    let status = 0;
    nomod.onCreate = async (c) => {
      status = await webhook(event(c.body.amount.replace(".00", ".000"), c.body.reference_id));
    };
    const asked = await ask(f);
    expect(status).toBe(200);
    expect(await online(asked.id)).toMatchObject({ status: "paid", checkoutId: checkouts.at(-1)!.id });
  });

  it("settling at the same moment as a counter payment of all of it: one of the two gets the money", async () => {
    for (let i = 0; i < 3; i++) {
      const f = await family();
      const asked = await ask(f);
      const [status, taken] = await Promise.all([
        webhook(event(asked.total, asked.id)),
        counter(f.children[0]!, asked.amount),
      ]);
      expect(status).toBe(200);
      const year = (await terms(f.children[0]!)).reduce((s, t) => s + t.total, 0);
      expect(await held(f.children[0]!)).toBeLessThanOrEqual(year);
      const now = await online(asked.id);
      if (now.status === "to_match") expect(taken.ok).toBe(true);
      else expect(now.status).toBe("paid");
      await sound();
    }
  });

  it("settling at the same moment as a fee save on the same child", async () => {
    for (let i = 0; i < 3; i++) {
      const f = await family();
      const [child] = f.children as [Child];
      const asked = await ask(f);
      const [{ version }] = await db().execute<{ version: number }>(sql`
        select fp.version from ${feePlan} fp join enrolment e on e.fee_plan_id = fp.id where e.id = ${child.enrolmentId}`);
      const [status, saved] = await Promise.all([
        webhook(event(asked.total, asked.id)),
        saveDiscount(
          ADMIN,
          discountInput.parse({
            enrolmentId: child.enrolmentId,
            version,
            name: "Made-up discount",
            flat: 500,
            reason: "Fictional",
          }),
        ),
      ]);
      expect(status).toBe(200);
      expect(saved.ok).toBe(true);
      expect(["paid", "to_match"]).toContain((await online(asked.id)).status);
      await sound();
    }
  });
});
