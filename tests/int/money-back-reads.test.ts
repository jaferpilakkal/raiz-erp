import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { daniel, frozenPlan, ten } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { studentFees, studentMovements, studentPayments } from "@/lib/db/collection";
import { enrolment, feePlan, feePlanLine, institution } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { cancelInput, collectInput, feeLinesInput, refundInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { saveFeeLines } from "@/lib/workflows/collection/fees";
import { cancelReceipt, carryOverpaid, refundOverpaid } from "@/lib/workflows/collection/money";
import { areaId, BUDS, gradeId, RLC, RZG, YEAR_RZG } from "./forms";
import { assertMoneyHeld } from "./money";

// M14 task 8: F2's reads after a carry, a refund and a cancellation, on Daniel (KG-1 new, Al Wathba; Al Wathba terms 3,840 · 3,920 · 2,940).
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m14reads-${Date.now()}`;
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
const fees = async (id: string) => (await studentFees(SUPER, id, TODAY))!;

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

const REFUND_DAY = "2027-11-16";
const refund = (enrolmentId: string, amount: number, who = SUPER) =>
  refundOverpaid(
    who,
    refundInput(REFUND_DAY).parse({
      enrolmentId,
      term: 2,
      amount,
      refundedOn: REFUND_DAY,
      mode: "account_transfer",
      reference: "TRF 90417",
      reason: "Transport not used",
    }),
    REFUND_DAY,
  );

describe("F2 reads after money moved back (plan M14 decision 8)", () => {
  it("a carry shows as Carried to Term 3 −760 and Carried from Term 2 +760, and in the activity with who", async () => {
    const id = await overpaidDaniel("R1");
    expect(await carryOverpaid(COLLECTOR, { enrolmentId: id, term: 2, amount: 760 })).toMatchObject({
      ok: true,
      amount: 760,
    });
    const m = await studentMovements(id);
    expect(m.map((x) => [x.kind, x.term, x.amount, x.on]).sort()).toEqual([
      ["carry_in", 3, 760, expect.any(String)],
      ["carry_out", 2, -760, expect.any(String)],
    ]);
    expect(m.every((x) => x.by)).toBe(true);
    const f = await fees(id);
    expect(f.movements).toHaveLength(2);
    const lines = f.activity.map((a) => a.title);
    expect(lines).toContain("carried 760 from Term 2 to Term 3");
    expect(lines.filter((t) => t?.startsWith("carried"))).toHaveLength(1); // one line per carry
    expect(f.activity.find((a) => a.title?.startsWith("carried"))!.actorName).toBeTruthy();
    expect(f.terms.map((t) => t.overpaid)).toEqual([0, 0, 0]);
  });

  it("a refund is one row −760 with its refund letter and credit note, and a line in the activity", async () => {
    const id = await overpaidDaniel("R2");
    const r = await refund(id, 760);
    if (!r.ok) throw new Error(`refund refused: ${r.code}`);
    const [row] = await studentMovements(id);
    expect(row).toMatchObject({
      kind: "refund",
      term: 2,
      amount: -760,
      on: REFUND_DAY,
      creditNoteNo: r.creditNoteNo,
      letterId: r.letterId,
      creditNoteId: r.creditNoteId,
      reason: "Transport not used",
    });
    const f = await fees(id);
    expect(f.paidThisYear).toBe(3840 + 3920 - 760); // as the Year box
    expect(f.activity.map((a) => a.title)).toContain(
      `refunded 760 · Term 2 · Account transfer · ${r.creditNoteNo} · Transport not used`,
    );
    expect(f.terms[1]).toMatchObject({ paid: 3160, overpaid: 0 });
    await assertMoneyHeld(id);
  });

  it("a cancelled receipt stays listed with its credit note and reason, counts nowhere, and is in the activity", async () => {
    const id = await daniel1("R3");
    const a = await pay(id, 3840, "2027-04-10");
    const b = await pay(id, 1000, "2027-09-05");
    if (!a.ok || !b.ok) throw new Error("payment refused");
    const c = await cancelReceipt(
      SUPER,
      cancelInput.parse({ paymentId: b.paymentId, reason: "Wrong amount typed" }),
      REFUND_DAY,
    );
    if (!c.ok) throw new Error(`cancel refused: ${c.code}`);
    const rows = await studentPayments(id);
    expect(rows.map((r) => [r.receiptNo, r.cancelled?.creditNoteNo ?? null])).toEqual([
      [b.receiptNo, c.creditNoteNo],
      [a.receiptNo, null],
    ]);
    expect(rows[0]!.cancelled).toMatchObject({
      reason: "Wrong amount typed",
      creditNoteId: c.creditNoteId,
    });
    expect(rows[0]!.cancelled!.by).toBeTruthy();
    expect(rows[1]!.imported).toBe(false);
    const f = await fees(id);
    expect(f.paidThisYear).toBe(3840); // the cancelled receipt counts nowhere
    expect(f.payments).toHaveLength(2);
    const lines = f.activity.map((x) => x.title);
    expect(lines).toContain(`cancelled receipt ${b.receiptNo} · ${c.creditNoteNo} · Wrong amount typed`);
    await assertMoneyHeld(id);
  });

  it("the reads return null outside scope (the page and its dialogs then answer 404)", async () => {
    const id = await overpaidDaniel("R4");
    expect(await studentFees(COLLECTOR, id, TODAY)).not.toBeNull();
    expect(await studentFees(as("accountant", [RLC]), id, TODAY)).toBeNull();
    expect(await studentFees(as("academic_coordinator", [RZG]), id, TODAY)).toBeNull();
    expect(await studentFees(as("accountant", []), id, TODAY)).toBeNull();
    expect(await studentFees(SUPER, crypto.randomUUID(), TODAY)).toBeNull();
  });
});
