import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { daniel, frozenPlan, ten } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { studentFees } from "@/lib/db/collection";
import { enrolment, feePlan, feePlanLine, institution, payment, refund, termEntry } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { cancelInput, collectInput, type CarryInput, feeLinesInput, refundInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { saveFeeLines } from "@/lib/workflows/collection/fees";
import { cancelReceipt, carryOverpaid, refundOverpaid } from "@/lib/workflows/collection/money";
import { areaId, BUDS, gradeId, RZG, YEAR_RZG } from "./forms";
import { assertMoneyHeld, cancelPayment, clearNumbers, insertPayment } from "./money";

// M14 task 7: the money invariant over a seeded random sequence, on three Daniels (KG-1 new, Al Wathba; Al Wathba terms 3,840 · 3,920 · 2,940).
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m14inv-${Date.now()}`;
const TODAY = "2027-11-15";
const NOW = new Date("2027-11-15T10:00:00+04:00");
const as = (role: Role, institutionIds: string[]): AuthUser => ({
  id: ADMIN_ID,
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
});
const COLLECTOR = as("admission_officer", [RZG]);
const SUPER = as("super_admin", []);

const made: string[] = [];
const trn = new Map<string, string | null>();

async function daniel1(label: string) {
  const grade = await gradeId("KG-1");
  const plan = computeFeePlan(daniel);
  const [fp] = await db()
    .insert(feePlan)
    .values({
      institutionId: RZG,
      academicYearId: YEAR_RZG,
      gradeId: grade,
      admissionType: "new",
      ...frozenPlan(),
    })
    .returning();
  const home = await areaId("Al Wathba", RZG);
  await db()
    .insert(feePlanLine)
    .values(
      plan.lines.map((l, i) => ({
        feePlanId: fp!.id,
        kind: l.kind === "tuition" || l.kind === "transport" ? l.kind : ("adhoc" as const),
        areaId: l.kind === "transport" ? home : null,
        label: l.label,
        chargeBasis: l.basis,
        amount: l.amount,
        standardAmount: l.kind === "tuition" || l.kind === "transport" ? l.amount : null,
        sortOrder: i,
        monthMask: l.months,
        term: l.term ?? null,
      })),
    );
  const [r] = await db().execute<{ id: string }>(sql`
    with s as (insert into student (admission_no, full_name, dob, gender, status)
      values (${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2022-01-01', 'boy', 'active') returning id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status)
    select s.id, ${YEAR_RZG}, ${RZG}, ${BUDS}, ${grade}, 'new'::admission_type, '2027-04-01', ${fp!.id},
      'approved'::enrolment_status from s returning id`);
  made.push(r!.id);
  return r!.id;
}

// a fixed default, so the coverage assertions at the end cannot flake; MONEY_SEED tries another
const SEED = Number(process.env.MONEY_SEED ?? 20271129) >>> 0;
const STEPS = 240;
const fail = (step: number, what: string) => `seed=${SEED} step=${step} ${what}`;

// mulberry32: a tiny seeded PRNG, so a failing run can be replayed with MONEY_SEED=<seed>
function mulberry32(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fees = async (id: string) => (await studentFees(SUPER, id, TODAY))!;
// payments in the order they were collected: the database promises no order of its own, and the run must replay
const collected: string[] = [];
const collect = async (enrolmentId: string, amount: number, receivedOn: string) => {
  const r = await collectPayment(
    COLLECTOR,
    collectInput.parse({ enrolmentId, amount, mode: "pos", reference: "POS-1", receivedOn }),
    TODAY,
    NOW,
  );
  if (r.ok) collected.push(r.paymentId);
  return r;
};
const refundIn = (enrolmentId: string, term: number, amount: number, refundedOn: string) =>
  refundInput("2027-12-31").parse({
    enrolmentId,
    term,
    amount,
    refundedOn,
    mode: "account_transfer",
    reference: "TRF 1",
    reason: "Invariant run",
  });

beforeAll(async () => {
  trn.set(RZG, (await db().select({ t: institution.trn }).from(institution).where(eq(institution.id, RZG)))[0]!.t);
  await withActor(ADMIN_ID, "test", (tx) =>
    tx.update(institution).set({ trn: "100000000000003" }).where(eq(institution.id, RZG)),
  );
}, 60_000);

afterAll(async () => {
  for (const [id, t] of trn)
    await withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn: t }).where(eq(institution.id, id)));
  if (!made.length) return;
  // insert-only money rows go with the triggers off, as in the M12 tests
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    const ids = sql.join(
      made.map((m) => sql`${m}::uuid`),
      sql`, `,
    );
    const list = async (col: string) =>
      sql`(${sql.join(
        (
          await tx.execute<{ id: string }>(
            sql.raw(`select ${col} as id from enrolment where id in (${made.map((m) => `'${m}'`).join(",")})`),
          )
        ).map((r) => sql`${r.id}::uuid`),
        sql`, `,
      )})`;
    const plans = await list("fee_plan_id");
    const students = await list("student_id");
    await tx.execute(sql`delete from term_entry where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from document where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from refund where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from payment where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_change_note where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in ${plans}`);
    await tx.execute(sql`delete from discount where fee_plan_id in ${plans}`);
    await tx.delete(enrolment).where(inArray(enrolment.id, made));
    await tx.execute(sql`delete from fee_plan where id in ${plans}`);
    await tx.execute(sql`delete from student where id in ${students}`);
  });
  await clearNumbers(RZG);
});

describe("the money invariant (plan M14 decision 11)", () => {
  it(`Σ entries = receipts − refunds and no term below zero after each of ${STEPS} random steps (seed ${SEED})`, async () => {
    console.log(`money invariant seed=${SEED}`);
    const rnd = mulberry32(SEED);
    const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
    const pick = <T>(xs: T[]) => xs[int(0, xs.length - 1)]!;
    const ids = [await daniel1("I1"), await daniel1("I2"), await daniel1("I3")];
    const done: Record<string, number> = {};
    const tally = (k: string, ok: boolean) =>
      (done[`${k}:${ok ? "ok" : "refused"}`] = (done[`${k}:${ok ? "ok" : "refused"}`] ?? 0) + 1);
    // every refusal comes back as { ok: false, code } with a code the workflow knows, never a throw
    const expectCode = (step: number, what: string, r: { ok: boolean; code?: string }, codes: string[]) => {
      tally(what, r.ok);
      if (!r.ok) expect(codes, fail(step, `${what} refused with ${r.code}`)).toContain(r.code);
    };
    const date = () => `2027-${String(int(4, 11)).padStart(2, "0")}-${String(int(1, 15)).padStart(2, "0")}`;

    for (let step = 1; step <= STEPS; step++) {
      const id = pick(ids);
      const kind = pick([
        "collect",
        "collect",
        "collect",
        "collect",
        "untick",
        "untick",
        "carry",
        "carry",
        "refund",
        "refund",
        "cancel",
        "cancel",
        "refuse",
      ]);
      const f = await fees(id);
      const owed = f.terms.reduce((a, t) => a + t.total - t.paid, 0); // the year balance, below 0 when overpaid
      const above = () => Math.max(1, owed + int(1, 500));
      const step_ = `${kind} on ${id}`;
      try {
        if (kind === "collect") {
          // sometimes above the year's balance, which must be refused
          const over = rnd() < 0.15;
          // often the whole balance: only a term paid in full can become overpaid, which carry and refund need
          const part = rnd() < 0.5 ? Math.max(1, owed) : int(1, Math.max(1, Math.min(owed, 2500)));
          const amount = over ? above() : part;
          const r = await collect(id, amount, date());
          if (over) expect(r, fail(step, step_)).toEqual({ ok: false, code: "over_balance" });
          expectCode(step, "collect", r, ["over_balance"]);
        } else if (kind === "untick") {
          const [e] = await db().select().from(enrolment).where(eq(enrolment.id, id));
          const lines = await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e!.feePlanId));
          const t = lines.find((l) => l.kind === "transport")!;
          const [fp] = await db().select().from(feePlan).where(eq(feePlan.id, e!.feePlanId));
          const mask = ten(rnd() < 0.25 ? 1023 : 1023 & ~(int(1, 15) << int(0, 6)));
          const r = await saveFeeLines(
            COLLECTOR,
            feeLinesInput.parse({ enrolmentId: id, version: fp!.version, rows: [{ id: t.id, mask }], reason: "away" }),
            TODAY,
          );
          expectCode(step, "untick", r, ["invalid", "reason_needed"]);
        } else if (kind === "carry") {
          const over = [1, 2].filter((t) => f.terms[t - 1]!.overpaid > 0); // mostly a term that has something to move
          const term = (over.length && rnd() < 0.8 ? pick(over) : int(1, 2)) as 1 | 2;
          const r = await carryOverpaid(COLLECTOR, { enrolmentId: id, term, amount: f.terms[term - 1]!.overpaid });
          // a carry succeeds exactly when the term is overpaid
          if (f.terms[term - 1]!.overpaid > 0) expect(r.ok, fail(step, `${step_} term ${term}`)).toBe(true);
          expectCode(step, "carry", r, ["not_overpaid"]);
        } else if (kind === "refund") {
          const over = [1, 2, 3].filter((t) => f.terms[t - 1]!.overpaid > 0);
          const term = over.length && rnd() < 0.8 ? pick(over) : int(1, 3);
          const o = f.terms[term - 1]!.overpaid;
          const amount = rnd() < 0.3 ? o + int(1, 300) : int(1, Math.max(1, o));
          const r = await refundOverpaid(SUPER, refundIn(id, term, amount, date()), TODAY);
          if (o <= 0) expect(r, fail(step, `${step_} term ${term}`)).toEqual({ ok: false, code: "not_overpaid" });
          else if (amount > o)
            expect(r, fail(step, `${step_} term ${term}`)).toEqual({ ok: false, code: "over_overpaid" });
          else expect(r.ok, fail(step, `${step_} term ${term} amount ${amount} overpaid ${o}`)).toBe(true);
          expectCode(step, "refund", r, ["not_overpaid", "over_overpaid"]);
        } else if (kind === "cancel") {
          const rows = (await db().select().from(payment).where(eq(payment.enrolmentId, id))).sort(
            (a, b) => collected.indexOf(a.id) - collected.indexOf(b.id),
          );
          if (rows.length) {
            const p = pick(rows);
            // what the rule says before the workflow runs: refused exactly when a term would go below zero
            const held = await db().select().from(termEntry).where(eq(termEntry.enrolmentId, id));
            const below = held
              .filter((x) => x.paymentId === p.id && x.kind === "payment")
              .some((x) => held.filter((y) => y.term === x.term).reduce((a, y) => a + y.amount, 0) < x.amount);
            const r = await cancelReceipt(
              SUPER,
              cancelInput.parse({ paymentId: p.id, reason: "Invariant run" }),
              TODAY,
            );
            if (p.cancelledAt) expect(r, fail(step, step_)).toEqual({ ok: false, code: "already_cancelled" });
            else if (below) expect(r, fail(step, step_)).toEqual({ ok: false, code: "term_below_zero" });
            else expect(r.ok, fail(step, step_)).toBe(true);
            expectCode(step, "cancel", r, ["already_cancelled", "term_below_zero"]);
          }
        } else {
          // refusals that always hold: Term 3 carry, a future refund date, a collect with no balance claimed beyond
          const which = int(0, 2);
          if (which === 0) {
            const r = await carryOverpaid(COLLECTOR, { enrolmentId: id, term: 3 } as unknown as CarryInput);
            expect(r, fail(step, "carry term 3")).toEqual({ ok: false, code: "no_next_term" });
          } else if (which === 1) {
            const r = await refundOverpaid(SUPER, refundIn(id, 2, 1, "2027-11-16"), TODAY);
            expect(r, fail(step, "refund dated tomorrow")).toEqual({ ok: false, code: "invalid" });
          } else {
            const r = await collect(id, above(), date());
            expect(r, fail(step, "collect over the balance")).toEqual({ ok: false, code: "over_balance" });
          }
        }
        await assertMoneyHeld(id);
      } catch (err) {
        throw new Error(fail(step, `${step_}: ${err instanceof Error ? err.message : String(err)}`), { cause: err });
      }
    }
    console.log(`money invariant seed=${SEED}`, JSON.stringify(done));
    for (const k of ["collect:ok", "untick:ok", "carry:ok", "refund:ok", "cancel:ok", "cancel:refused"])
      expect(done[k] ?? 0, `seed=${SEED} never reached ${k}`).toBeGreaterThan(0);
    for (const id of ids) await assertMoneyHeld(id);
  }, 180_000);
});

describe("the database keeps the sums itself, when a transaction ends (DR-36)", () => {
  const BROKEN = "fee_sums_broken";
  type Entry = Pick<typeof termEntry.$inferInsert, "term" | "amount" | "kind" | "paymentId" | "refundId" | "carryId">;
  let child: string;
  let other: string;
  let n = 0;
  beforeAll(async () => void ([child, other] = [await daniel1("S1"), await daniel1("S2")]));
  const said = (write: Promise<unknown>) =>
    write.then(
      () => "saved",
      (e: Error & { cause?: Error }) => e.cause?.message ?? e.message,
    );
  const entries = (...rows: (Entry & { enrolmentId?: string })[]) =>
    rows.map((r) => ({ enrolmentId: child, createdBy: ADMIN_ID, ...r }));
  const put = (...rows: Parameters<typeof entries>) =>
    said(
      db()
        .insert(termEntry)
        .values(entries(...rows)),
    );
  const at = () => ({ enrolmentId: child, institutionId: RZG, academicYearId: YEAR_RZG, createdBy: ADMIN_ID });
  const money = { mode: "cash" as const, beforeVatFils: 95238, vatFils: 4762, amount: 1000 };
  const paidInto = (...terms: [number, number][]) =>
    said(
      db().transaction(async (tx) => {
        const no = `${TAG}-R-${++n}`;
        const [p] = await tx
          .insert(payment)
          .values({ ...at(), ...money, receivedOn: "2026-01-01", receiptNo: no })
          .returning();
        if (terms.length)
          await tx
            .insert(termEntry)
            .values(entries(...terms.map(([term, amount]) => ({ term, amount, kind: "payment" as const, paymentId: p!.id })))); // prettier-ignore
      }),
    );

  it("a payment is in the terms with its whole amount", async () => {
    expect(await paidInto()).toBe(BROKEN);
    expect(await paidInto([1, 999])).toBe(BROKEN);
    expect(await paidInto([1, 600], [2, 400])).toBe("saved");
  });

  it("a cancelled payment is taken out of the terms it was in, and only a cancelled one", async () => {
    const pay = () => insertPayment({ ...at(), ...money, receivedOn: "2026-01-01", receiptNo: `${TAG}-R-${++n}` });
    const off = (no: number) => ({
      cancelledBy: ADMIN_ID,
      cancelReason: "Paid twice",
      creditNoteNo: `${TAG}-CN-${no}`,
    });
    const p = await pay();
    const out = { amount: -1000, kind: "cancellation" as const, paymentId: p.id };
    expect(await put({ ...out, term: 1 })).toBe(BROKEN); // it stands
    const alone = db()
      .update(payment)
      .set({ cancelledAt: new Date(), ...off(++n) });
    expect(await said(alone.where(eq(payment.id, p.id)))).toBe(BROKEN);
    const elsewhere = db().transaction(async (tx) => {
      await tx
        .update(payment)
        .set({ cancelledAt: new Date(), ...off(++n) })
        .where(eq(payment.id, p.id));
      await tx.insert(termEntry).values(entries({ ...out, term: 2 }));
    });
    expect(await said(elsewhere)).toBe(BROKEN);
    expect(await said(cancelPayment(p.id, off(++n)))).toBe("saved");
  });

  it("a refund entry put in the wrong term refused", async () => {
    const back = (term: number, amount = -1000) =>
      said(
        db().transaction(async (tx) => {
          const [r] = await tx
            .insert(refund)
            .values({
              ...at(),
              ...money,
              term: 1,
              refundedOn: "2026-01-01",
              reason: "Paid twice",
              creditNoteNo: `${TAG}-CN-${++n}`,
            }) // prettier-ignore
            .returning();
          await tx.insert(termEntry).values(entries({ term, amount, kind: "refund", refundId: r!.id }));
        }),
      );
    expect(await back(2)).toBe(BROKEN);
    expect(await back(1, -999)).toBe(BROKEN);
    expect(await back(1)).toBe("saved");
  });

  it("a carry leaves one term and reaches the next, of the same child", async () => {
    const carry = (term: number, amount: number, over: { enrolmentId?: string } = {}) => {
      const carryId = crypto.randomUUID();
      return put(
        { term: 1, amount: -50, kind: "carry_out", carryId },
        { term, amount, kind: "carry_in", carryId, ...over },
      );
    };
    expect(await put({ term: 1, amount: -50, kind: "carry_out", carryId: crypto.randomUUID() })).toBe(BROKEN);
    expect(await carry(3, 50)).toBe(BROKEN);
    expect(await carry(2, 40)).toBe(BROKEN);
    expect(await carry(2, 50, { enrolmentId: other })).toBe(BROKEN);
    expect(await carry(2, 50)).toBe("saved");
  });
});
