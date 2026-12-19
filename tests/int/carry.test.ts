import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { daniel, frozenPlan, ten } from "@/tests/factories";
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
  payment,
  termEntry,
} from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { carryInput, collectInput, type CarryInput, feeLinesInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { saveFeeLines } from "@/lib/workflows/collection/fees";
import { carryOverpaid } from "@/lib/workflows/collection/money";
import { areaId, BUDS, gradeId, RLC, RZG, YEAR_RZG } from "./forms";
import { assertMoneyHeld } from "./money";

// M14 task 3: carryOverpaid on Daniel (KG-1 new, Al Wathba; Al Wathba terms 3,840 · 3,920 · 2,940).
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m14carry-${Date.now()}`;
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

const pay = (enrolmentId: string, amount: number, receivedOn: string, who = COLLECTOR) =>
  collectPayment(
    who,
    collectInput.parse({ enrolmentId, amount, mode: "pos", reference: "POS-1", receivedOn }),
    TODAY,
    NOW,
  );
// Term 3 is passed straight to the workflow: the schema refuses it, the workflow must too
const carry = (enrolmentId: string, term: number, who = COLLECTOR, amount = 760) =>
  carryOverpaid(who, { enrolmentId, term, amount } as CarryInput);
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
        rows: [{ id: t.id, mask: ten(1023 & ~(3 << 5)) }],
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
  await db().execute(sql`delete from number_counter where institution_id = ${RZG} and academic_year_id = ${YEAR_RZG}`);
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
    await tx.execute(sql`delete from payment where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_change_note where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in ${plans}`);
    await tx.execute(sql`delete from discount where fee_plan_id in ${plans}`);
    await tx.delete(enrolment).where(inArray(enrolment.id, made));
    await tx.execute(sql`delete from fee_plan where id in ${plans}`);
    await tx.execute(sql`delete from student where id in ${students}`);
  });
});

describe("carryOverpaid (plan M14 decision 2)", () => {
  it("Daniel's 760 moves from Term 2 to Term 3: Term 2 Paid 3,160, Term 3 paid 760, one carry_id, nothing else written", async () => {
    const id = await overpaidDaniel("C1");
    const payments = (await db().select().from(payment).where(eq(payment.enrolmentId, id))).length;
    const docs = (await db().select().from(document).where(eq(document.enrolmentId, id))).length;
    const counters = JSON.stringify(
      await db().select().from(numberCounter).where(eq(numberCounter.institutionId, RZG)),
    );

    const r = await carry(id, 2);
    expect(r).toMatchObject({ ok: true, amount: 760 });

    const f = await fees(id);
    expect(f.terms[1]).toMatchObject({ total: 3160, paid: 3160, state: "Paid", overpaid: 0 });
    expect(f.terms[2]).toMatchObject({ paid: 760 });
    const moved = (await entriesOf(id)).filter((x) => x.kind === "carry_out" || x.kind === "carry_in");
    expect(moved.map((x) => [x.kind, x.term, x.amount]).sort()).toEqual([
      ["carry_in", 3, 760],
      ["carry_out", 2, -760],
    ]);
    expect(new Set(moved.map((x) => x.carryId)).size).toBe(1);
    expect(moved[0]!.carryId).toBe(r.ok ? r.carryId : "");
    expect(moved.every((x) => x.paymentId === null && x.createdBy === ADMIN_ID)).toBe(true);
    expect((await db().select().from(payment).where(eq(payment.enrolmentId, id))).length).toBe(payments);
    expect((await db().select().from(document).where(eq(document.enrolmentId, id))).length).toBe(docs);
    expect(JSON.stringify(await db().select().from(numberCounter).where(eq(numberCounter.institutionId, RZG)))).toBe(
      counters,
    );
    await assertMoneyHeld(id);

    // the carry is spent: a second one finds nothing overpaid in Term 2
    expect(await carry(id, 2)).toEqual({ ok: false, code: "not_overpaid" });
    await assertMoneyHeld(id);
  });

  it("refuses Term 3 (no_next_term) and a term that is not overpaid (not_overpaid), writing nothing", async () => {
    const id = await overpaidDaniel("C2");
    const before = (await entriesOf(id)).length;
    expect(await carry(id, 3)).toEqual({ ok: false, code: "no_next_term" });
    expect(await carry(id, 1)).toEqual({ ok: false, code: "not_overpaid" });
    expect((await entriesOf(id)).length).toBe(before);
    expect(carryInput.safeParse({ enrolmentId: id, term: 3, amount: 760 }).success).toBe(false); // the schema also stops it
    // the figure confirmed is no longer what is overpaid: nothing moves
    expect(await carry(id, 2, COLLECTOR, 700)).toEqual({ ok: false, code: "changed" });
    expect((await entriesOf(id)).length).toBe(before);
    await assertMoneyHeld(id);
  });

  it("who may carry: the officer and super admin; not the accountant, the coordinator, another institution's officer", async () => {
    const [a, b] = [await overpaidDaniel("C3"), await overpaidDaniel("C4")];
    const refused = { ok: false, code: "out_of_scope" };
    // changed with the owner's decision of 7 Dec 2026: the officer carries, the accountant no longer does
    expect(await carry(a, 2, as("accountant", [RZG]))).toEqual(refused);
    expect(await carry(a, 2, as("academic_coordinator", [RZG]))).toEqual(refused);
    expect(await carry(a, 2, as("admission_officer", [RLC]))).toEqual(refused);
    expect(await carry(a, 2, { ...COLLECTOR, isActive: false })).toEqual(refused);
    expect(await carry(crypto.randomUUID(), 2)).toEqual(refused);
    expect(await carry(a, 2, COLLECTOR)).toMatchObject({ ok: true });
    expect(await carry(b, 2, SUPER)).toMatchObject({ ok: true });
    await assertMoneyHeld(a);
    await assertMoneyHeld(b);
  });

  it("a carry and a payment for one student queue: both succeed, the payment sees the carried 760", async () => {
    const id = await overpaidDaniel("C5");
    // either order gives the same totals: 2,000 paid and 760 carried both land on Term 3 (owes 2,940)
    const rs = await Promise.all([carry(id, 2), pay(id, 2000, "2027-11-15")]);
    expect(rs.every((r) => r.ok)).toBe(true);
    const f = await fees(id);
    expect(f.terms.map((t) => t.paid)).toEqual([3840, 3160, 2760]);
    await assertMoneyHeld(id);
  });

  it("two carries of one term at once: one moves the 760, the other finds nothing overpaid", async () => {
    const id = await overpaidDaniel("C6");
    const rs = await Promise.all([carry(id, 2), carry(id, 2)]);
    expect(rs.map((r) => (r.ok ? "ok" : r.code)).sort()).toEqual(["not_overpaid", "ok"]);
    expect((await fees(id)).terms.map((t) => t.paid)).toEqual([3840, 3160, 760]);
    await assertMoneyHeld(id);
  });
});
