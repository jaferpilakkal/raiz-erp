import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { daniel } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { studentFees } from "@/lib/db/collection";
import {
  document,
  enrolment,
  feePlan,
  feePlanLine,
  institution,
  numberCounter,
  refund,
  termEntry,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { collectInput, feeLinesInput, refundInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { saveFeeLines } from "@/lib/workflows/collection/fees";
import { importPayments } from "@/lib/workflows/collection/import";
import { refundOverpaid } from "@/lib/workflows/collection/money";
import { areaId, BUDS, gradeId, RZG, YEAR } from "./forms";
import { assertMoneyHeld } from "./money";

// M14 task 4: refundOverpaid on Daniel (KG-1 new, Al Wathba; Al Wathba terms 3,840 · 3,920 · 2,940).
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m14refund-${Date.now()}`;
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
    .values({ institutionId: RZG, academicYearId: YEAR, gradeId: grade, admissionType: "new", frozenAt: new Date() })
    .returning();
  const home = await areaId("Al Wathba");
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
    select s.id, ${YEAR}, ${RZG}, ${BUDS}, ${grade}, 'new'::admission_type, '2027-04-01', ${fp!.id},
      'approved'::enrolment_status from s returning id`);
  made.push(r!.id);
  return r!.id;
}

const pay = (enrolmentId: string, amount: number, receivedOn: string, who = COLLECTOR) =>
  collectPayment(
    who,
    collectInput.parse({ enrolmentId, amount, mode: "pos", reference: "POS-1", receivedOn }),
    TODAY,
    NOW,
  );
const refundIn = (enrolmentId: string, over: Partial<Record<string, unknown>> = {}) =>
  refundInput("2027-12-31").parse({
    enrolmentId,
    term: 2,
    amount: 760,
    refundedOn: "2027-11-16",
    mode: "account_transfer",
    reference: "TRF 90417",
    reason: "Away in November",
    ...over,
  });
const doRefund = (
  enrolmentId: string,
  over: Partial<Record<string, unknown>> = {},
  who = SUPER,
  today = "2027-11-16",
) => refundOverpaid(who, refundIn(enrolmentId, over), today);
const fees = async (id: string) => (await studentFees(SUPER, id, TODAY))!;
const entriesOf = (id: string) => db().select().from(termEntry).where(eq(termEntry.enrolmentId, id));

/** Daniel paid 3,840 and 3,920, then Nov + Dec transport unticked: Term 2 owes 3,160 and is overpaid 760. */
async function overpaidDaniel(label: string) {
  const id = await daniel1(label);
  expect(await pay(id, 3840, "2027-04-10")).toMatchObject({ ok: true });
  expect(await pay(id, 3920, "2027-09-05")).toMatchObject({ ok: true });
  const [e] = await db().select().from(enrolment).where(eq(enrolment.id, id));
  const lines = await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e!.feePlanId));
  const t = lines.find((l) => l.kind === "transport")!;
  const [fp] = await db().select().from(feePlan).where(eq(feePlan.id, e!.feePlanId));
  expect(
    await saveFeeLines(
      COLLECTOR,
      feeLinesInput.parse({
        enrolmentId: id,
        version: fp!.version,
        rows: [{ id: t.id, mask: 1023 & ~(3 << 5) }],
        reason: "away in November",
      }),
      TODAY,
    ),
  ).toMatchObject({ ok: true });
  expect((await fees(id)).terms.map((x) => x.overpaid)).toEqual([0, 760, 0]);
  return id;
}

beforeAll(async () => {
  trn.set(RZG, (await db().select({ t: institution.trn }).from(institution).where(eq(institution.id, RZG)))[0]!.t);
  await withActor(ADMIN_ID, "test", (tx) =>
    tx.update(institution).set({ trn: "100000000000003" }).where(eq(institution.id, RZG)),
  );
}, 60_000);

afterAll(async () => {
  await db().execute(sql`delete from number_counter where institution_id = ${RZG} and academic_year_id = ${YEAR}`);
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
});

describe("refundOverpaid (plan M14 decision 3)", () => {
  it("Daniel's overpaid 760 is refunded: credit note RZG-CN-2027-0001, VAT in fils, a refund entry, both documents", async () => {
    const id = await overpaidDaniel("R1");
    const r = await doRefund(id);
    expect(r).toMatchObject({ ok: true, creditNoteNo: "RZG-CN-2027-0001" });

    const [row] = await db().select().from(refund).where(eq(refund.enrolmentId, id));
    expect(row).toMatchObject({
      term: 2,
      amount: 760,
      refundedOn: "2027-11-16",
      mode: "account_transfer",
      reference: "TRF 90417",
      reason: "Away in November",
      creditNoteNo: "RZG-CN-2027-0001",
      beforeVatFils: 72381,
      vatFils: 3619,
      createdBy: ADMIN_ID,
    });
    const moved = (await entriesOf(id)).filter((x) => x.kind === "refund");
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({ term: 2, amount: -760, refundId: row!.id, paymentId: null });
    expect((await fees(id)).terms[1]).toMatchObject({ total: 3160, paid: 3160, state: "Paid", overpaid: 0 });

    const docs = await db().select().from(document).where(eq(document.refundId, row!.id));
    expect(docs.map((d) => d.kind).sort()).toEqual(["credit_note", "refund_letter"]);
    for (const d of docs) {
      expect(d).toMatchObject({ version: 1, reason: "refund", enrolmentId: id, paymentId: null });
      expect(d.contentHash).toMatch(/^[0-9a-f]{64}$/);
    }
    const letter = docs.find((d) => d.kind === "refund_letter")!;
    expect(letter.snapshot).toMatchObject({ title: "REFUND LETTER", creditNoteNo: "RZG-CN-2027-0001" });
    expect(docs.find((d) => d.kind === "credit_note")!.snapshot).toMatchObject({
      title: "CREDIT NOTE",
      reverses: "Refund of Term 2 overpaid",
    });
    await assertMoneyHeld(id);
  });

  it("a term overpaid by imported money is refunded like any other (M16 Q6 A): refund, letter, credit note of our series", async () => {
    const id = await daniel1("R0");
    const adm = `${TAG.toUpperCase()}-R0`;
    const imp = await importPayments(
      [
        {
          line: 2,
          admissionNo: adm,
          receiptNo: `${TAG}-S1`,
          receivedOn: "2027-04-10",
          amount: "3840",
          mode: "pos",
          reference: "",
          note: "",
        },
        {
          line: 3,
          admissionNo: adm,
          receiptNo: `${TAG}-S2`,
          receivedOn: "2027-09-05",
          amount: "3920",
          mode: "pos",
          reference: "",
          note: "",
        },
      ],
      ADMIN_ID,
      { apply: true, today: TODAY, now: NOW },
    );
    expect(imp).toMatchObject({ ok: true, applied: true });
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, id));
    const lines = await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e!.feePlanId));
    const t = lines.find((l) => l.kind === "transport")!;
    const [fp] = await db().select().from(feePlan).where(eq(feePlan.id, e!.feePlanId));
    expect(
      await saveFeeLines(
        COLLECTOR,
        feeLinesInput.parse({
          enrolmentId: id,
          version: fp!.version,
          rows: [{ id: t.id, mask: 1023 & ~(3 << 5) }],
          reason: "away in November",
        }),
        TODAY,
      ),
    ).toMatchObject({ ok: true });
    expect((await fees(id)).terms.map((x) => x.overpaid)).toEqual([0, 760, 0]);

    const r = await doRefund(id);
    expect(r).toMatchObject({ ok: true, creditNoteNo: expect.stringMatching(/^RZG-CN-2027-\d{4}$/) });
    const [row] = await db().select().from(refund).where(eq(refund.enrolmentId, id));
    expect(row).toMatchObject({ term: 2, amount: 760, beforeVatFils: 72381, vatFils: 3619 });
    const docs = await db().select().from(document).where(eq(document.refundId, row!.id));
    expect(docs.map((d) => d.kind).sort()).toEqual(["credit_note", "refund_letter"]);
    expect((await fees(id)).terms[1]).toMatchObject({ paid: 3160, overpaid: 0 });
    await assertMoneyHeld(id);
  });

  it("refuses more than the overpaid (over_overpaid) and a term not overpaid (not_overpaid), writing nothing", async () => {
    const id = await overpaidDaniel("R2");
    const before = (await entriesOf(id)).length;
    expect(await doRefund(id, { amount: 761 })).toEqual({ ok: false, code: "over_overpaid" });
    expect(await doRefund(id, { term: 1, amount: 1 })).toEqual({ ok: false, code: "not_overpaid" });
    expect(await doRefund(id, { term: 3, amount: 1 })).toEqual({ ok: false, code: "not_overpaid" });
    expect(await doRefund(id, { refundedOn: "2027-11-16" }, SUPER, "2027-11-15")).toEqual({
      ok: false,
      code: "invalid",
    });
    expect((await entriesOf(id)).length).toBe(before);
    expect(await db().select().from(refund).where(eq(refund.enrolmentId, id))).toHaveLength(0);
    // a part refund leaves the rest refundable
    expect(await doRefund(id, { amount: 100 })).toMatchObject({ ok: true });
    expect((await fees(id)).terms[1]).toMatchObject({ overpaid: 660 });
    expect(await doRefund(id, { amount: 661 })).toEqual({ ok: false, code: "over_overpaid" });
    await assertMoneyHeld(id);
  });

  it("refuses with no TRN (no_trn) before any number is taken, and the accountant (out_of_scope)", async () => {
    const id = await overpaidDaniel("R3");
    const counters = async () =>
      JSON.stringify(await db().select().from(numberCounter).where(eq(numberCounter.institutionId, RZG)));
    const held = await counters();
    expect(await doRefund(id, {}, COLLECTOR)).toEqual({ ok: false, code: "out_of_scope" });
    await withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn: null }).where(eq(institution.id, RZG)));
    try {
      expect(await doRefund(id)).toEqual({ ok: false, code: "no_trn" });
    } finally {
      await withActor(ADMIN_ID, "test", (tx) =>
        tx.update(institution).set({ trn: "100000000000003" }).where(eq(institution.id, RZG)),
      );
    }
    expect(await counters()).toBe(held);
    expect(await db().select().from(refund).where(eq(refund.enrolmentId, id))).toHaveLength(0);
    await assertMoneyHeld(id);
  });

  it("two refunds of the whole 760 at once: one pays back, the other finds nothing overpaid", async () => {
    const id = await overpaidDaniel("R6");
    const rs = await Promise.all([doRefund(id), doRefund(id)]);
    expect(rs.map((r) => (r.ok ? "ok" : r.code)).sort()).toEqual(["not_overpaid", "ok"]);
    expect((await fees(id)).terms[1]).toMatchObject({ paid: 3160, overpaid: 0 });
    await assertMoneyHeld(id);
  });

  it("two refunds take consecutive credit-note numbers", async () => {
    const a = await overpaidDaniel("R4");
    const b = await overpaidDaniel("R5");
    const one = await doRefund(a, { amount: 10 });
    const two = await doRefund(b, { amount: 20 });
    if (!one.ok || !two.ok) throw new Error("refunds refused");
    const n = (s: string) => Number(s.slice(-4));
    expect(n(two.creditNoteNo)).toBe(n(one.creditNoteNo) + 1);
    await assertMoneyHeld(a);
    await assertMoneyHeld(b);
  });
});
