import {
  checkoutOf,
  checkouts,
  cleanOnline,
  counts,
  nomod,
  NOW,
  online,
  openForMoney,
  receiptsMade,
  sound,
} from "./online";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { familyFees } from "@/lib/db/family/fees";
import { hashToken, linkOf, openLink, payLinkFor, payYears } from "@/lib/db/online";
import { checkPayment, createPayLink, startPayment, type PayWhat } from "@/lib/workflows/collection/online";
import { cleanBooks, pupil, SUPER, testBooks, type TestBooks } from "./books";
import { OFFICER, OLD_YEAR, RLC, RZG } from "./forms";
import { portal } from "./family-portal";
import { authUserFor } from "./users";

// Stage 4 task 6.3: asking for a payment, and the payment link's asking.
const TAG = `s4pay-${Date.now()}`;
const p = portal(TAG);
const DAY = "2027-10-25";
const office = authUserFor(OFFICER, "admission_officer", RLC);
let restore: () => Promise<void>;
let elsewhere: TestBooks; // an institution with no Nomod account
let n = 0;

const back = (id: string) => ({
  success: `https://raiz.test/family/pay/${id}`,
  failure: "https://raiz.test/family/fees?pay=failed",
  cancelled: "https://raiz.test/family/fees?pay=cancelled",
});

async function family() {
  const email = `${++n}.${TAG}@example.com`;
  const aisha = await p.admit(email, { studentName: `Aisha ${TAG} ${n}` });
  const bilal = await p.admit(email, { studentName: `Bilal ${TAG} ${n}`, dob: "2016-06-06" });
  const zayd = await p.atGlobal(email, { studentName: `Zayd ${TAG} ${n}` });
  const userId = await p.signIn(aisha.familyId);
  return { aisha, bilal, zayd, user: { userId, familyId: aisha.familyId, email, name: null } };
}
type Family = Awaited<ReturnType<typeof family>>;

const rows = async (f: Family, institutionId = RLC) =>
  (await familyFees(f.user, DAY)).tables.find((t) => t.institutionId === institutionId)!.rows;
const sum = async (f: Family, key: "month" | "pending", at = RLC) =>
  (await rows(f, at)).reduce((s, r) => s + r[key], 0);
const start = (f: Family, what: PayWhat, amount: number, institutionId = RLC) =>
  startPayment({ family: f.user }, { institutionId, what, amount }, back);
const lastId = () => checkouts.at(-1)!.body.reference_id;
const partsOf = (id: string) =>
  db().execute<{ enrolment_id: string; amount: number }>(
    sql`select enrolment_id, amount from online_payment_part where online_payment_id = ${id}`,
  );

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  restore = await openForMoney();
  elsewhere = await testBooks("NOM", null);
}, 60_000);
beforeEach(() => {
  vi.setSystemTime(NOW);
  nomod.down = false;
});
afterAll(async () => {
  await cleanOnline();
  await cleanBooks([elsewhere.id]);
  await p.cleanup();
  await restore();
  vi.useRealTimers();
});

describe("asking for a payment", () => {
  it.each(["month", "all"] as const)("asks for what Fees shows (%s), with a part for each child", async (what) => {
    const f = await family();
    const key = what === "month" ? "month" : "pending";
    const amount = await sum(f, key);
    expect(amount).toBeGreaterThan(0);
    expect(await start(f, what, amount)).toEqual({ ok: true, url: expect.stringContaining("http://127.0.0.1:1/pay/") });
    const id = lastId();
    expect(await online(id)).toMatchObject({
      status: "waiting",
      what,
      source: "login",
      familyId: f.user.familyId,
      amountFils: amount * 100,
      checkoutId: checkoutOf(id).id,
      askedBy: f.user.userId,
    });
    const fees = await rows(f);
    expect((await partsOf(id)).map((x) => [x.enrolment_id, x.amount]).sort()).toEqual(
      fees.map((r) => [r.enrolmentId, r[key]]).sort(),
    );
    // the other institution's child is no part of it, and Nomod is told nobody's name, email or phone
    const c = checkoutOf(id);
    expect(c.body.amount).toBe(`${amount}.00`);
    expect(c.key).toBe("made-up-key-RLC");
    const sent = JSON.stringify(c.body);
    for (const secret of [TAG, "Aisha", "+971", f.user.email]) expect(sent).not.toContain(secret);
    // asking pays nothing
    expect(await receiptsMade(id)).toEqual([]);
  });

  it("each institution is asked for by itself, with its own account", async () => {
    const f = await family();
    const amount = await sum(f, "pending", RZG);
    expect((await start(f, "all", amount, RZG)).ok).toBe(true);
    expect(checkouts.at(-1)!.key).toBe("made-up-key-RZG");
    expect((await partsOf(lastId())).map((x) => x.enrolment_id)).toEqual([f.zayd.enrolmentId]);
  });

  it("asks for last year's debt there too and pays it first; its receipt names that year, with a number of this one", async () => {
    const f = await family();
    const old = await p.yearBefore(f.bilal, 540);
    const amount = await sum(f, "month");
    expect((await rows(f)).find((r) => r.enrolmentId === old)).toMatchObject({ month: 540, pending: 540 });
    expect((await start(f, "month", amount)).ok).toBe(true);
    const id = lastId();
    expect(await partsOf(id)).toContainEqual({ enrolment_id: old, amount: 540 });
    const c = checkoutOf(id);
    c.status = "paid";
    c.charges = [{ id: `ch_${id}`, amount, status: "succeeded" }];
    const receipts = await checkPayment(id);
    expect(receipts).toHaveLength(3);
    const [first] = await db().execute<{ enrolment_id: string; year: string }>(
      sql`select enrolment_id, snapshot->'student'->>'year' as year from document where id = ${receipts[0]!}`,
    );
    expect(first).toEqual({ enrolment_id: old, year: "2025-2026" });
    const series = await db().execute<{ academic_year_id: string }>(
      sql`select academic_year_id from number_counter where institution_id = ${RLC} and kind = 'receipt'`,
    );
    expect(series.map((s) => s.academic_year_id)).not.toContain(OLD_YEAR);
    expect((await rows(f)).some((r) => r.enrolmentId === old)).toBe(false); // settled: no row any more
    await sound();
  });

  it("refuses a figure that is not today's, an institution with nothing or with no account, and writes nothing", async () => {
    const [mine, theirs] = [await family(), await family()];
    const amount = await sum(mine, "pending");
    const before = await counts();
    expect(await start(mine, "all", amount - 1)).toMatchObject({ ok: false, code: "changed" });
    expect(await start(mine, "all", amount, elsewhere.id)).toMatchObject({ ok: false, code: "off" });
    // another family's child is never this family's to pay: only its own years are read
    expect(await start(mine, "all", amount + (await sum(theirs, "pending")))).toMatchObject({ code: "changed" });
    expect(await counts()).toEqual(before);
  });

  it("says nothing was taken when Nomod cannot be reached, and leaves a waiting row without a checkout", async () => {
    const f = await family();
    nomod.down = true;
    const r = await start(f, "all", await sum(f, "pending"));
    expect(r).toEqual({ ok: false, code: "unreachable", message: expect.stringContaining("Nothing was taken") });
    const [row] = await db().execute<{ status: string; checkout_id: string | null }>(
      sql`select status, checkout_id from online_payment where family_id = ${f.user.familyId}`,
    );
    expect(row).toEqual({ status: "waiting", checkout_id: null });
  });

  it("allows ten an hour for a family", async () => {
    const f = await family();
    const amount = await sum(f, "pending");
    for (let i = 0; i < 10; i++) expect((await start(f, "all", amount)).ok, `${i}`).toBe(true);
    expect(await start(f, "all", amount)).toMatchObject({ ok: false, code: "busy" });
  });

  it("the page asks Nomod by its own checkout, and settles only what Nomod calls paid and ours", async () => {
    const f = await family();
    await start(f, "all", await sum(f, "pending"));
    const id = lastId();
    const c = checkoutOf(id);
    nomod.down = true;
    expect(await checkPayment(id)).toEqual([]);
    nomod.down = false;
    c.status = "expired";
    expect(await checkPayment(id)).toEqual([]);
    c.status = "paid";
    const reference = c.body.reference_id;
    c.body.reference_id = "somebody-else";
    expect(await checkPayment(id)).toEqual([]);
    c.body.reference_id = reference;
    // no charge is named: no receipt yet, the webhook will name it
    expect(await checkPayment(id)).toEqual([]);
    expect(await online(id)).toMatchObject({ status: "waiting" });
    c.charges = [{ id: `ch_${id}`, amount: Number(c.body.amount), status: "succeeded" }];
    expect(await checkPayment(id)).toHaveLength(2);
    expect(await online(id)).toMatchObject({ status: "paid", chargeId: `ch_${id}` });
    const made = await receiptsMade(id);
    expect(made.map((x) => x.reference)).toEqual([`ch_${id}`, `ch_${id}`]);
    await sound();
  });
});

describe("a payment link", () => {
  const tokenOf = (url: string) => url.split("/pay/")[1]!;

  it("is one child's, holds only its hash, and asks for today's amount of the kind chosen", async () => {
    const id = await pupil(RLC, `Link ${TAG}`);
    // the fee account's button: Term 1 and two of Term 2's four months, or both terms begun
    expect(await payLinkFor(RLC, id, DAY)).toEqual({ month: 4500, all: 6300 });
    const made = await createPayLink(office, { enrolmentId: id, what: "all" });
    if (!made.ok) throw new Error(made.code);
    const token = tokenOf(made.url);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [row] = await db().execute<{ n: number }>(
      sql`select count(*)::int as n from pay_link p where p::text like ${`%${token}%`}`,
    );
    expect(row!.n).toBe(0);
    const link = (await openLink(token))!;
    expect(link).toMatchObject({ enrolmentId: id, tokenHash: hashToken(token), createdBy: OFFICER });
    const [year] = await payYears([id], DAY);
    const before = await counts();
    await openLink(token); // opening writes nothing
    expect(await counts()).toEqual(before);
    // 9,000 by term 2,700, 3,600 and 2,700: two have begun
    expect(year).toBeDefined();
    const r = await startPayment({ link }, { institutionId: RLC, what: "all", amount: 6300 }, back);
    expect(r.ok).toBe(true);
    expect(await online(lastId())).toMatchObject({ source: "link", familyId: null, askedBy: null, amountFils: 630000 });
  });

  it("is refused where there is nothing to pay, no account, or no right; an old or unknown one opens nothing", async () => {
    const id = await pupil(RLC, `Old ${TAG}`);
    const made = await createPayLink(office, { enrolmentId: id, what: "all" });
    if (!made.ok) throw new Error(made.code);
    const token = tokenOf(made.url);
    expect(await openLink(token, new Date(NOW.getTime() + 29 * 86_400_000))).not.toBeNull();
    const late = new Date(NOW.getTime() + 30 * 86_400_000);
    expect(await openLink(token, late)).toBeNull();
    expect(await linkOf(token, late)).toMatchObject({ old: true });
    for (const wrong of ["", "nothing", "A".repeat(43), `${token}x`]) expect(await openLink(wrong)).toBeNull();

    const theirs = authUserFor(OFFICER, "admission_officer", RZG);
    expect(await createPayLink(theirs, { enrolmentId: id, what: "all" })).toEqual({ ok: false, code: "out_of_scope" });
    const coordinator = authUserFor(SUPER, "academic_coordinator", RLC);
    expect(await createPayLink(coordinator, { enrolmentId: id, what: "all" })).toEqual({
      ok: false,
      code: "out_of_scope",
    });
    const paid = await pupil(RLC, `Paid ${TAG}`);
    vi.setSystemTime(new Date("2027-03-01T10:00:00+04:00")); // before the year: nothing is due
    expect(await createPayLink(office, { enrolmentId: paid, what: "all" })).toEqual({ ok: false, code: "nothing" });
    vi.setSystemTime(NOW);
    const far = await pupil(elsewhere.id);
    const admin = authUserFor(SUPER, "super_admin");
    expect(await createPayLink(admin, { enrolmentId: far, what: "all" })).toEqual({ ok: false, code: "off" });
  });
});
