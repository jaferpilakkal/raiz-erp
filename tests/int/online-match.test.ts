import { cleanOnline, counts, event, NOW, online, openForMoney, receiptsMade, sound, webhook } from "./online";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { byDay, netOf } from "@/lib/books/waiting";
import { bell } from "@/lib/db/bell";
import { dayDocuments, openFlags, receiptsOf } from "@/lib/db/books/day";
import { entriesList } from "@/lib/db/books/entries";
import { onItsWay } from "@/lib/db/books/waiting";
import { studentFees } from "@/lib/db/collection";
import { db } from "@/lib/db/client";
import { familyFees } from "@/lib/db/family/fees";
import { menuCounts } from "@/lib/db/menu";
import { countToMatch, paymentsToMatch, studentsOwing } from "@/lib/db/online";
import { paymentsLog } from "@/lib/db/payments";
import { flagReceipt } from "@/lib/workflows/books/day";
import { startBooks } from "@/lib/workflows/books/start";
import { markPaidBack, matchPayment, receiveCharge, startPayment } from "@/lib/workflows/collection/online";
import { withActor } from "@/lib/db/with-actor";
import { ADMIN, cleanBooks, pupil, SUPER, testBooks } from "./books";
import { OFFICER, RLC, RZG } from "./forms";
import { clearNumbers } from "./money";
import { portal } from "./family-portal";
import { authUserFor } from "./users";

// Stage 4 tasks 6.5 and 6.6: Payments to match, the lists that name "Payment link", and Nomod's fee in Accounts.
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { matchAction, paidBackAction, payLinkAction } = await import("@/lib/actions/collection");
const { settleFlagAction } = await import("@/lib/actions/books");

const TAG = `s4match-${Date.now()}`;
const p = portal(TAG);
const DAY = "2027-10-25";
const login = (role: Parameters<typeof authUserFor>[1], at = RLC) => ({
  ...authUserFor(OFFICER, role, at),
  employmentId: null,
});
const officer = login("admission_officer");
const accountant = login("accountant");
let restore: () => Promise<void>;
let pupilId: string;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  restore = await openForMoney();
  await clearNumbers(RLC);
  pupilId = await pupil(RLC, `Owing ${TAG}`);
}, 60_000);
beforeEach(async () => {
  vi.setSystemTime(NOW);
  // each test starts with nothing to match
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(sql`delete from online_payment where status <> 'paid' and source = 'elsewhere'
      and id not in (select online_payment_id from payment where online_payment_id is not null)`);
  });
});
afterAll(async () => {
  await cleanOnline();
  await p.cleanup();
  await restore();
  await clearNumbers(RLC);
  vi.useRealTimers();
});

/** A payment made in Nomod itself, waiting to be matched: its id. */
async function unplaced(amount: string, fee: string | null = "8.584") {
  const charge = `ch_${crypto.randomUUID()}`;
  expect(await webhook(event(amount, null, { charge, fee }))).toBe(200);
  const [r] = await db().execute<{ id: string }>(sql`select id from online_payment where charge_id = ${charge}`);
  return r!.id;
}
const bellOf = async (user: typeof officer) => (await bell(user)).filter((i) => i.key.startsWith("match:"));

describe("Payments to match", () => {
  it("is seen and counted by who may decide at that institution, and rings their bell until decided", async () => {
    const id = await unplaced("500.000");
    expect(await paymentsToMatch(officer)).toMatchObject([
      { id, who: null, children: [], why: "not_ours", paidFils: 50000, institutionId: RLC },
    ]);
    for (const user of [officer, accountant]) {
      expect(await countToMatch(user)).toBe(1);
      expect((await menuCounts(user)).toMatch).toBe(1);
      expect(await bellOf(user)).toMatchObject([
        { key: `match:${id}`, text: "Online payment of AED 500 to match", fresh: true },
      ]);
    }
    for (const user of [login("admission_officer", RZG), login("academic_coordinator")]) {
      expect(await countToMatch(user)).toBe(0);
      expect(await paymentsToMatch(user)).toEqual([]);
      expect(await bellOf(user)).toEqual([]);
    }
  });

  it("for a student: the counter's receipt, taken by Payment link, and it leaves the list and the bell", async () => {
    const id = await unplaced("500.000");
    expect((await studentsOwing(officer, RLC, DAY)).find((s) => s.enrolmentId === pupilId)).toMatchObject({
      owes: 9000,
      name: `Owing ${TAG}`,
    });
    session.user = officer;
    const form = new FormData();
    form.set("enrolmentId", pupilId);
    expect(await matchAction(id, undefined, form)).toEqual({ ok: true, message: "Receipt made." });
    expect(await online(id)).toMatchObject({ status: "matched", why: "not_ours", decidedBy: OFFICER });
    expect(await receiptsMade(id)).toMatchObject([
      { amount: 500, createdBy: null, mode: "nomod", enrolmentId: pupilId, receivedOn: DAY },
    ]);
    expect(await countToMatch(officer)).toBe(0);
    expect(await bellOf(officer)).toEqual([]);
    expect(await matchAction(id, undefined, form)).toMatchObject({ error: { code: "decided" } });
    await sound();
  });

  it("is refused above what the student owes, for another institution's student, and without the right", async () => {
    const big = await unplaced("10000.000");
    const before = await counts();
    expect(await matchPayment(officer, { id: big, enrolmentId: pupilId })).toEqual({ ok: false, code: "over_balance" });
    const odd = await unplaced("1800.500");
    expect(await matchPayment(officer, { id: odd, enrolmentId: pupilId })).toEqual({ ok: false, code: "not_dirhams" });
    const kg = await p.atGlobal(`kg.${TAG}@example.com`);
    expect(await matchPayment(officer, { id: big, enrolmentId: kg.enrolmentId })).toEqual({
      ok: false,
      code: "out_of_scope",
    });
    for (const user of [login("admission_officer", RZG), accountant, login("academic_coordinator")])
      expect(await matchPayment(user, { id: big, enrolmentId: pupilId })).toEqual({ ok: false, code: "out_of_scope" });
    expect((await counts()).payments).toBe(before.payments);
    expect(await online(big)).toMatchObject({ status: "to_match" });
    session.user = login("academic_coordinator");
    expect(await payLinkAction({ enrolmentId: pupilId, what: "all" })).toMatchObject({ ok: false });
  });

  it("is paid back only by who may refund, once", async () => {
    const id = await unplaced("500.000");
    session.user = officer;
    expect(await paidBackAction(id)).toMatchObject({ error: { code: "out_of_scope" } });
    expect(await markPaidBack(officer, id)).toEqual({ ok: false, code: "out_of_scope" });
    session.user = accountant;
    expect(await paidBackAction(id)).toEqual({ ok: true, message: "Marked as paid back." });
    expect(await online(id)).toMatchObject({ status: "paid_back", decidedBy: OFFICER });
    expect(await paidBackAction(id)).toMatchObject({ error: { code: "decided" } });
    expect(await countToMatch(accountant)).toBe(0);
  });

  it("decided twice at once: one wins", async () => {
    const id = await unplaced("100.000");
    const [other, before] = [await pupil(RLC, `Other ${TAG}`), await counts()];
    const both = await Promise.all([
      matchPayment(officer, { id, enrolmentId: pupilId }),
      matchPayment(officer, { id, enrolmentId: other }),
      markPaidBack(login("institution_admin"), id),
    ]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    const made = (await counts()).payments - before.payments;
    expect(made).toBe((await online(id)).status === "matched" ? 1 : 0);
    await sound();
  });
});

describe('the lists name "Payment link" as who took an online payment', () => {
  it("in the payments log and its filter, the fee account, the day close, the books' entries and a flag", async () => {
    const email = `${TAG}@example.com`;
    const aisha = await p.admit(email, { studentName: `Aisha ${TAG}` });
    const userId = await p.signIn(aisha.familyId);
    const family = { userId, familyId: aisha.familyId, email, name: null };
    const amount = (await familyFees(family, DAY)).pending;
    const r = await startPayment({ family }, { institutionId: RLC, what: "all", amount }, (id) => ({
      success: id,
      failure: id,
      cancelled: id,
    }));
    expect(r.ok).toBe(true);
    const [{ id }] = await db().execute<{ id: string }>(
      sql`select id from online_payment where family_id = ${family.familyId}`,
    );
    expect(await webhook(event(`${amount}.000`, id))).toBe(200);
    const [made] = await receiptsMade(id);

    const log = async (takenBy?: string) => paymentsLog(officer, { from: DAY, to: DAY, takenBy });
    const all = await log();
    const mine = all.rows.find((x) => x.no === made!.receiptNo)!;
    expect(mine).toMatchObject({ takenBy: "Payment link", amount, mode: "nomod" });
    expect(all.takers).toContainEqual({ id: "link", name: "Payment link" });
    const linked = await log("link");
    expect(linked.rows.map((x) => x.takenBy)).toEqual(linked.rows.map(() => "Payment link"));
    expect(linked.rows.map((x) => x.no)).toContain(made!.receiptNo);
    expect((await log(OFFICER)).rows.map((x) => x.no)).not.toContain(made!.receiptNo);

    const account = (await studentFees(officer, aisha.enrolmentId, DAY))!;
    expect(account.payments).toMatchObject([{ receiptNo: made!.receiptNo, takenBy: "Payment link" }]);
    expect(account.activity).toContainEqual(expect.objectContaining({ actorName: "Payment link" }));

    const documents = await dayDocuments(db(), RLC, DAY);
    const doc = documents.find((d) => d.no === made!.receiptNo)!;
    expect(doc).toMatchObject({ collectorId: "link", collector: "Payment link", mode: "nomod" });
    expect(receiptsOf(documents)).toContainEqual(
      expect.objectContaining({ collector: "Payment link", mode: "nomod", counted: false }),
    );
    const entries = await entriesList(db(), RLC, { month: "" });
    expect(entries.find((e) => e.what === made!.receiptNo)).toMatchObject({ savedBy: "Payment link", kind: "fee" });
    const flagged = await flagReceipt(SUPER, { institutionId: RLC, entryId: doc.id, note: "Fictional flag" });
    expect(flagged.ok).toBe(true);
    expect((await openFlags(login("institution_admin"))).find((f) => f.no === made!.receiptNo)).toMatchObject({
      collector: "Payment link",
    });
    // nobody took it, so whoever may collect there sees it and settles it; nobody else does
    const flag = (await openFlags(officer)).find((f) => f.no === made!.receiptNo)!;
    expect(flag).toBeDefined();
    for (const user of [login("admission_officer", RZG), login("academic_coordinator")])
      expect((await openFlags(user)).map((f) => f.id)).not.toContain(flag.id);
    const settle = new FormData();
    settle.set("flagId", flag.id);
    settle.set("note", "Fictional: checked in Nomod");
    session.user = login("admission_officer", RZG);
    expect(await settleFlagAction(RLC, undefined, settle)).toMatchObject({ ok: false });
    session.user = officer;
    expect(await settleFlagAction(RLC, undefined, settle)).toMatchObject({ ok: true });
    expect((await openFlags(officer)).map((f) => f.id)).not.toContain(flag.id);

    // 6.6: Nomod's fee, shared over the children it paid for, is what a payout is offered without
    const waiting = (await onItsWay(db(), RLC)).waiting.filter((w) => w.no === made!.receiptNo);
    expect(waiting).toMatchObject([{ key: "nomod_waiting", fils: amount * 100, feeFils: 858 }]);
    expect(netOf(waiting)).toEqual({ fils: amount * 100 - 858, unknown: 0 });
    expect(byDay(waiting, DAY)).toHaveLength(1);
    await sound();
  });

  it("shares one fee over two children's payments, and a fee unknown counts whole", async () => {
    const email = `two.${TAG}@example.com`;
    const a = await p.admit(email, { studentName: `Two A ${TAG}` });
    await p.admit(email, { studentName: `Two B ${TAG}`, dob: "2016-06-06" });
    const userId = await p.signIn(a.familyId);
    const family = { userId, familyId: a.familyId, email, name: null };
    const amount = (await familyFees(family, DAY)).pending;
    await startPayment({ family }, { institutionId: RLC, what: "all", amount }, (id) => ({
      success: id,
      failure: id,
      cancelled: id,
    }));
    const [{ id }] = await db().execute<{ id: string }>(
      sql`select id from online_payment where family_id = ${family.familyId}`,
    );
    await webhook(event(`${amount}.000`, id, { fee: null }));
    const nos = (await receiptsMade(id)).map((x) => x.receiptNo);
    const waiting = async () => (await onItsWay(db(), RLC)).waiting.filter((w) => nos.includes(w.no));
    expect((await waiting()).map((w) => w.feeFils)).toEqual([null, null]);
    // the fee arrives later, on the same charge
    const { chargeId } = await online(id);
    await webhook(event(`${amount}.000`, id, { charge: chargeId!, fee: "8.585" }));
    const shares = (await waiting()).map((w) => w.feeFils!);
    expect(shares[0]! + shares[1]!).toBe(859);
    expect(shares.every((s) => s > 0)).toBe(true);
    await sound();
  });
});

describe("books started after online payments", () => {
  it("posts them with no member of staff, and balances", async () => {
    const school = await testBooks("ONB", null);
    try {
      const child = await pupil(school.id);
      await receiveCharge(school.id, {
        eventId: `evt_start_${TAG}`,
        chargeId: `ch_start_${TAG}`,
        reference: null,
        amountFils: 210000,
        currency: "AED",
        feeFils: 858,
        netFils: 209142,
        paidAt: NOW,
      });
      const [{ id }] = await db().execute<{ id: string }>(
        sql`select id from online_payment where institution_id = ${school.id}`,
      );
      expect(await matchPayment(ADMIN, { id, enrolmentId: child })).toMatchObject({ ok: true });
      const started = await withActor(SUPER, "test", (tx) =>
        startBooks(tx, { institutionId: school.id, goLive: "2027-10-01", startedBy: SUPER }, [], DAY),
      );
      expect(started).toBe(true);
      const rows = await db().execute<{ by: string | null; key: string | null; fils: number }>(sql`
        select e.created_by as by, a.key, l.amount_fils::int as fils from book_entry e
        join book_line l on l.entry_id = e.id join book_account a on a.id = l.account_id
        where e.institution_id = ${school.id} and e.kind = 'fee'`);
      expect(rows.length).toBeGreaterThan(1);
      expect(rows.every((r) => r.by === null)).toBe(true);
      expect(rows.find((r) => r.key === "nomod_waiting")?.fils).toBe(210000);
      await sound();
    } finally {
      await cleanOnline();
      await cleanBooks([school.id]);
    }
  });
});
