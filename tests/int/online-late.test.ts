import {
  checkoutOf,
  checkouts,
  cleanOnline,
  event,
  nomod,
  NOW,
  online,
  openForMoney,
  receiptsMade,
  sound,
  webhook,
} from "./online";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getFamily, payerOf } from "@/lib/auth/family";
import { db } from "@/lib/db/client";
import { familyFees } from "@/lib/db/family/fees";
import { onlineOf } from "@/lib/db/online";
import { useTransport } from "@/lib/email/mailer";
import { askWaiting, checkPayment, startPayment } from "@/lib/workflows/collection/online";
import { RLC } from "./forms";
import { clearNumbers } from "./money";
import { portal } from "./family-portal";

// Stage 4 PR 6: the webhook that never comes, or names no time, and the login a last payment closes.
const session = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("@/lib/auth/supabase", async (original) => ({
  ...(await original<typeof import("@/lib/auth/supabase")>()),
  supabaseServer: async () => ({ auth: { getUser: async () => ({ data: { user: session.user } }) } }),
}));

// the webhook's mail is sent once the request has answered, and there is no request here
vi.mock("@/lib/email/after", () => ({ emailAfter: () => undefined }));

const TAG = `s4late-${Date.now()}`;
const p = portal(TAG);
const DAY = "2027-10-25";
let restore: () => Promise<void>;
let n = 0;
const sent: string[] = [];

async function family() {
  const email = `${++n}.${TAG}@example.com`;
  const child = await p.admit(email, { studentName: `Child ${TAG} ${n}` });
  const userId = await p.signIn(child.familyId);
  return { child, user: { userId, familyId: child.familyId, email, name: null } };
}

/** Everything pending asked for online: the payment's id, its checkout and the amount as Nomod writes it. */
async function ask(f: Awaited<ReturnType<typeof family>>) {
  const amount = (await familyFees(f.user, DAY)).pending;
  const r = await startPayment({ family: f.user }, { institutionId: RLC, what: "all", amount }, (id) => ({
    success: id,
    failure: id,
    cancelled: id,
  }));
  if (!r.ok) throw new Error(r.code);
  const id = checkouts.at(-1)!.body.reference_id;
  return { id, checkout: checkoutOf(id), amount, total: `${amount}.000` };
}
type Asked = Awaited<ReturnType<typeof ask>>;

/** As if it was asked this long ago, by the database's clock (the time of asking never changes, by trigger). */
const aged = (id: string, age: string) =>
  db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(sql`update online_payment set created_at = now() - ${age}::interval where id = ${id}`);
  });
/** The payer paid on Nomod's page and nothing has reached Raiz. */
const paidThere = (a: Asked, over: { charge?: string; time?: string } = {}) =>
  Object.assign(a.checkout, {
    status: "paid",
    charges: [{ id: over.charge ?? `ch_${a.id}`, amount: a.amount, status: "succeeded", payment_time: over.time }],
  });

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  restore = await openForMoney();
  await clearNumbers(RLC);
  useTransport({ sendMail: async (m) => void sent.push((m as { subject: string }).subject) });
}, 60_000);
beforeEach(async () => {
  await cleanOnline(); // the daily run asks about every waiting payment: each test starts with none
  vi.setSystemTime(NOW);
  nomod.down = false;
  session.user = null;
  sent.length = 0;
});
afterAll(async () => {
  useTransport(null);
  await cleanOnline();
  await p.cleanup();
  await restore();
  await clearNumbers(RLC);
  vi.useRealTimers();
});

describe("the daily run asks about what still waits", () => {
  it("settles a lost webhook once, with the receipt mailed, however often and whatever comes beside it", async () => {
    const [a, b] = [await ask(await family()), await ask(await family())];
    for (const x of [a, b]) {
      paidThere(x);
      await aged(x.id, "2 hours");
    }
    await Promise.all([askWaiting(), webhook(event(b.total, b.id, { charge: `ch_${b.id}` }))]);
    for (const x of [a, b]) {
      expect(await online(x.id)).toMatchObject({ status: "paid" });
      expect(await receiptsMade(x.id)).toHaveLength(1);
    }
    expect(sent.filter((s) => s.startsWith("Receipt"))).toContainEqual(expect.stringContaining(`Child ${TAG}`));
    const calls = nomod.calls;
    await askWaiting();
    expect(nomod.calls).toBe(calls);
    expect(await receiptsMade(a.id)).toHaveLength(1);
    await sound();
  });

  it("leaves alone what was asked within the hour or over 30 days ago, and stops when its time is up", async () => {
    const [young, old, due] = [await ask(await family()), await ask(await family()), await ask(await family())];
    for (const x of [young, old, due]) paidThere(x);
    await aged(old.id, "31 days");
    await aged(due.id, "29 days");
    const calls = nomod.calls;
    await askWaiting(0);
    expect(nomod.calls).toBe(calls);
    await askWaiting();
    expect(await online(due.id)).toMatchObject({ status: "paid" });
    for (const x of [young, old]) expect(await online(x.id)).toMatchObject({ status: "waiting" });
  });

  it("changes nothing while Nomod is down, and one it cannot answer for stops no other", async () => {
    const [gone, fine] = [await ask(await family()), await ask(await family())];
    paidThere(fine);
    await aged(gone.id, "3 hours");
    await aged(fine.id, "2 hours");
    nomod.down = true;
    await askWaiting();
    expect(await online(fine.id)).toMatchObject({ status: "waiting" });
    nomod.down = false;
    checkouts.splice(checkouts.indexOf(gone.checkout), 1); // Nomod answers 404 for the older one
    await askWaiting();
    expect(await online(gone.id)).toMatchObject({ status: "waiting" });
    expect(await online(fine.id)).toMatchObject({ status: "paid" });
  });

  it.each(["expired", "cancelled"])(
    "asks about an %s checkout once; a webhook after all still settles it",
    async (s) => {
      const a = await ask(await family());
      a.checkout.status = s;
      await aged(a.id, "2 hours");
      await askWaiting();
      const calls = nomod.calls;
      await askWaiting();
      expect(nomod.calls).toBe(calls);
      expect(await online(a.id)).toMatchObject({ status: "waiting" });
      expect(await webhook(event(a.total, a.id))).toBe(200);
      expect(await online(a.id)).toMatchObject({ status: "paid" });
    },
  );
});

describe("a paid checkout that names no single charge", () => {
  const unnamed = (a: Asked) => Object.assign(a.checkout, { status: "paid", charges: [] });

  it("waits for the webhook: one without our reference makes no second money beside a receipt", async () => {
    const [a, b] = [await ask(await family()), await ask(await family())];
    for (const x of [a, b]) unnamed(x);
    for (const x of [a, b]) expect(await checkPayment(x.id)).toEqual([]);
    await webhook(event(a.total, a.id));
    expect(await online(a.id)).toMatchObject({ status: "paid" });
    expect(await receiptsMade(a.id)).toHaveLength(1);
    // it names nothing of ours: it waits for a person, and no receipt exists for the same money
    await webhook(event(b.total, null));
    expect(await online(b.id)).toMatchObject({ status: "waiting" });
    expect(await receiptsMade(b.id)).toHaveLength(0);
    await sound();
  });

  it("goes to a person after three days, and a webhook after that only fills in its charge", async () => {
    const [young, old] = [await ask(await family()), await ask(await family())];
    for (const x of [young, old]) unnamed(x);
    await aged(young.id, "2 days");
    await aged(old.id, "4 days");
    await askWaiting();
    expect(await online(young.id)).toMatchObject({ status: "waiting" });
    expect(await online(old.id)).toMatchObject({ status: "to_match", why: "no_charge", paidFils: old.amount * 100 });
    expect(await receiptsMade(old.id)).toHaveLength(0);
    await webhook(event(old.total, old.id, { charge: `ch_${old.id}` }));
    expect(await online(old.id)).toMatchObject({ status: "to_match", why: "no_charge", chargeId: `ch_${old.id}` });
    await sound();
  });
});

describe("the order and the limit of the asking", () => {
  it("asks the newest first, and a page no more than sixty times an hour for one payment", async () => {
    const [older, newer] = [await ask(await family()), await ask(await family())];
    await aged(older.id, "5 hours");
    await aged(newer.id, "2 hours");
    nomod.asked.length = 0;
    await askWaiting();
    expect(nomod.asked).toEqual([newer.checkout.id, older.checkout.id]);

    const calls = nomod.calls;
    for (let i = 0; i < 65; i++) await checkPayment(older.id);
    expect(nomod.calls).toBe(calls + 59); // the daily run's was the first of the sixty
  });
});

describe("a webhook that names no time of payment", () => {
  it("takes the checkout's, asked before anything is settled; without an answer, the day it arrived", async () => {
    const [a, b] = [await ask(await family()), await ask(await family())];
    paidThere(a, { time: "2027-10-23T08:00:00Z" });
    await webhook(event(a.total, a.id, { charge: `ch_${a.id}` }));
    expect((await online(a.id)).paidAt).toEqual(new Date("2027-10-23T08:00:00Z"));
    expect((await receiptsMade(a.id))[0]!.receivedOn).toBe("2027-10-23");

    paidThere(b, { time: "2027-10-23T08:00:00Z" });
    nomod.down = true;
    await webhook(event(b.total, b.id));
    expect((await receiptsMade(b.id))[0]!.receivedOn).toBe(DAY);
    await sound();
  });
});

describe("the login a last payment closes", () => {
  it("still tells the sign-in that paid, and opens to nobody else", async () => {
    const [mine, theirs, closed] = [await family(), await family(), await family()];
    for (const f of [mine, closed]) await p.withdraw(f.child, "2027-09-30");
    const signedIn = async (userId: string | null) => {
      session.user = userId ? { id: userId } : null;
      return payerOf(await onlineOf(asked.id));
    };
    const asked = await ask(mine);
    expect(await signedIn(mine.user.userId)).toMatchObject({ familyId: mine.user.familyId });
    await webhook(event(asked.total, asked.id));
    expect(await online(asked.id)).toMatchObject({ status: "paid" });

    expect(await signedIn(mine.user.userId)).toBe("closed");
    expect(await getFamily()).toBeNull(); // nothing else opens to it
    expect(await signedIn(theirs.user.userId)).toBe("other");
    const last = await ask(closed);
    await webhook(event(last.total, last.id));
    expect(await signedIn(closed.user.userId)).toBe("other"); // another closed login
    expect(await signedIn(null)).toBe("signed_out");
    session.user = { id: mine.user.userId };
    expect(await payerOf(await onlineOf(last.id))).toBe("other");
    expect(await payerOf(null)).toBe("other");
  });
});
