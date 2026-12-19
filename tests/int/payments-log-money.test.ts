import "./setup";
import { rolesFor } from "./users";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aisha, daniel, frozenPlan, ten } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { paymentsLog } from "@/lib/db/payments";
import { discount, enrolment, feePlan, feePlanLine, institution } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { cancelInput, collectInput, feeLinesInput, refundInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { exportPayments } from "@/lib/workflows/collection/export";
import { saveFeeLines } from "@/lib/workflows/collection/fees";
import { cancelReceipt, refundOverpaid } from "@/lib/workflows/collection/money";
import { areaId, BUDS, gradeId, JUNIOR, RLC, RZG, YEAR, YEAR_RZG, yearOf } from "./forms";

// M14 task 8: F6 with a refund and a cancellation, on fictional pupils (Daniel at Raiz Global, Aisha at RLC), all by Nomod.
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m14log-${Date.now()}`;
const TODAY = "2027-11-15";
const NOW = new Date("2027-11-15T10:00:00+04:00");
const SUPER: AuthUser = { id: ADMIN_ID, ...rolesFor("super_admin", []), isActive: true, institutionIds: [] };
const COLLECTOR: AuthUser = {
  id: ADMIN_ID,
  ...rolesFor("admission_officer", [RLC]),
  isActive: true,
  institutionIds: [RLC],
};
// a cancellation is dated by the day it is made (now), so the range runs from today to the end of 2027
const REAL_TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });
const COLLECTOR_RZG: AuthUser = {
  ...COLLECTOR,
  ...rolesFor("admission_officer", [RZG]),
  institutionIds: [RZG],
};
const RANGE = { from: REAL_TODAY, to: "2027-12-31", mode: "nomod" as const };

const made: string[] = [];
const trn = new Map<string, string | null>();
const setTrn = (id: string, t: string | null) =>
  withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn: t }).where(eq(institution.id, id)));

async function aishaPupil(label: string) {
  const plan = computeFeePlan(aisha);
  const g7 = await gradeId("GRADE-7");
  const [fp] = await db()
    .insert(feePlan)
    .values({
      institutionId: RLC,
      academicYearId: YEAR,
      gradeId: g7,
      admissionType: "re_registration",
      ...frozenPlan(),
    })
    .returning();
  await db()
    .insert(feePlanLine)
    .values(
      plan.lines.map((l, i) => ({
        feePlanId: fp!.id,
        kind: l.kind === "tuition" ? ("tuition" as const) : ("adhoc" as const),
        label: l.label,
        chargeBasis: l.basis,
        amount: l.amount,
        standardAmount: l.kind === "tuition" ? l.amount : null,
        sortOrder: i,
        monthMask: l.months,
        term: l.term ?? null,
      })),
    );
  await db()
    .insert(discount)
    .values(
      aisha.discounts!.map((d) => ({
        feePlanId: fp!.id,
        kind: d.kind,
        name: d.name,
        percent: d.percent,
        flatAmount: d.flat,
        createdBy: ADMIN_ID,
      })),
    );
  const [r] = await db().execute<{ id: string }>(sql`
    with s as (insert into student (admission_no, full_name, dob, gender, status)
      values (${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2015-01-01', 'girl', 'active') returning id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status)
    select s.id, ${YEAR}, ${RLC}, ${JUNIOR}, ${g7}, 're_registration', '2027-04-01', ${fp!.id}, 'approved' from s returning id`);
  made.push(r!.id);
  return r!.id;
}
async function danielPupil(label: string) {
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

const pay = (id: string, amount: number, receivedOn: string, who = SUPER) =>
  collectPayment(
    who,
    collectInput.parse({ enrolmentId: id, amount, mode: "nomod", reference: `NM-${amount}`, receivedOn }),
    TODAY,
    NOW,
  );

let danielId = "";
let aishaId = "";
let cancelledNo = "";
let cancelNote = "";
let refundNote = "";
beforeAll(async () => {
  for (const id of [RZG, RLC]) {
    trn.set(id, (await db().select({ t: institution.trn }).from(institution).where(eq(institution.id, id)))[0]!.t);
    await setTrn(id, "100000000000003"); // fictional
    await db().execute(
      sql`delete from number_counter where institution_id = ${id} and academic_year_id = ${yearOf(id)}`,
    );
  }
  // Daniel: Term 1 and Term 2 paid, then Nov + Dec transport unticked, so Term 2 is overpaid 760: refunded by Nomod
  danielId = await danielPupil("D");
  expect(await pay(danielId, 3840, "2027-04-10")).toMatchObject({ ok: true });
  expect(await pay(danielId, 3920, "2027-09-05")).toMatchObject({ ok: true });
  const [e] = await db().select().from(enrolment).where(eq(enrolment.id, danielId));
  const lines = await db().select().from(feePlanLine).where(eq(feePlanLine.feePlanId, e!.feePlanId));
  const [fp] = await db().select().from(feePlan).where(eq(feePlan.id, e!.feePlanId));
  expect(
    await saveFeeLines(
      COLLECTOR_RZG,
      feeLinesInput.parse({
        enrolmentId: danielId,
        version: fp!.version,
        rows: [{ id: lines.find((l) => l.kind === "transport")!.id, mask: ten(1023 & ~(3 << 5)) }],
        reason: "away in November",
      }),
      TODAY,
    ),
  ).toMatchObject({ ok: true });
  const r = await refundOverpaid(
    SUPER,
    refundInput("2027-12-31").parse({
      enrolmentId: danielId,
      term: 2,
      amount: 760,
      refundedOn: "2027-11-16",
      mode: "nomod",
      reference: "NM-REF-1",
      reason: "Away in November",
    }),
    "2027-11-16",
  );
  expect(r).toMatchObject({ ok: true });
  refundNote = r.ok ? r.creditNoteNo : "";
  // Aisha: Term 1 paid, then 1,922 typed instead of 1,292, and that receipt cancelled
  aishaId = await aishaPupil("A");
  expect(await pay(aishaId, 3317, "2027-04-10")).toMatchObject({ ok: true });
  const wrong = await pay(aishaId, 1922, "2027-09-05");
  if (!wrong.ok) throw new Error("payment refused");
  cancelledNo = wrong.receiptNo;
  const c = await cancelReceipt(
    SUPER,
    cancelInput.parse({ paymentId: wrong.paymentId, reason: "Wrong amount typed" }),
    TODAY,
  );
  if (!c.ok || !c.creditNoteNo) throw new Error("cancel refused");
  cancelNote = c.creditNoteNo;
}, 90_000);

afterAll(async () => {
  for (const [id, t] of trn) {
    await db().execute(
      sql`delete from number_counter where institution_id = ${id} and academic_year_id = ${yearOf(id)}`,
    );
    await setTrn(id, t);
  }
  if (!made.length) return;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // money rows are insert-only by trigger
    const ids = sql.join(
      made.map((m) => sql`${m}::uuid`),
      sql`, `,
    );
    await tx.execute(sql`create temp table gone on commit drop as
      select student_id, fee_plan_id from enrolment where id in (${ids})`);
    await tx.execute(
      sql`delete from document_print where document_id in (select id from document where enrolment_id in (${ids}))`,
    );
    await tx.execute(sql`delete from document where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from term_entry where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from refund where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from payment where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from fee_change_note where enrolment_id in (${ids})`);
    await tx.execute(sql`delete from enrolment where id in (${ids})`);
    await tx.execute(sql`delete from student where id in (select student_id from gone)`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from discount where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from fee_plan where id in (select fee_plan_id from gone)`);
  });
});

describe("F6 with a refund and a cancellation (plan M14 decision 9)", () => {
  it("lists the refund and the cancellation as rows and keeps the cancelled receipt struck, counted nowhere", async () => {
    const { rows, totals } = await paymentsLog(SUPER, RANGE);
    const mine = rows.filter((r) => r.studentName.startsWith(TAG));
    expect(mine).toHaveLength(6);
    expect(rows).toHaveLength(6);
    const refundRow = mine.find((r) => r.kind === "refund")!;
    expect(refundRow).toMatchObject({
      date: "2027-11-16",
      no: refundNote,
      terms: [2],
      mode: "nomod",
      reference: "NM-REF-1",
      amount: -760,
      beforeVatFils: -72381,
      vatFils: -3619,
    });
    const cancellation = mine.find((r) => r.kind === "cancellation")!;
    expect(cancellation).toMatchObject({
      date: REAL_TODAY,
      no: cancelNote,
      amount: null,
      note: `Cancelled · ${cancelledNo} · Wrong amount typed`,
    });
    expect(mine.find((r) => r.no === cancelledNo)).toMatchObject({ kind: "payment", cancelled: true, amount: null });
    expect(mine.filter((r) => r.kind === "payment" && !r.cancelled).map((r) => r.amount)).toEqual(
      expect.arrayContaining([3840, 3920, 3317]),
    );
    // Nomod: 3,840 + 3,920 + 3,317 in (the cancelled 1,922 counts nowhere), the 760 refunded is apart
    expect(totals.byMode.nomod).toBe(3840 + 3920 + 3317);
    expect(totals).toMatchObject({ received: 3840 + 3920 + 3317, net: 3840 + 3920 + 3317 - 760, refunds: 760 });
  });

  it("is newest first: the cancellation (today) ahead of the 2027 rows", async () => {
    const { rows } = await paymentsLog(SUPER, RANGE);
    expect(rows.map((r) => r.date)).toEqual([...rows.map((r) => r.date)].sort().reverse());
    expect(rows.at(0)?.kind).toBe("refund"); // 16 Nov 2027, the latest date
  });

  it("the accountant of one institution sees only that institution's rows", async () => {
    const { rows, totals } = await paymentsLog(COLLECTOR, RANGE); // RLC: Aisha
    expect(rows.every((r) => r.studentName.startsWith(TAG) && r.kind !== "refund")).toBe(true);
    expect(rows).toHaveLength(3);
    expect(totals).toMatchObject({ received: 3317, net: 3317, refunds: 0 });
  });

  it("the CSV has the refund (negative, VAT in fils) and the cancellation, and the cancelled receipt without an amount", async () => {
    const csv = (await exportPayments(SUPER, RANGE)).toString();
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(7);
    expect(lines[0]).toMatch(/,Amount,Amount before VAT,VAT,Taken by,Note$/);
    expect(lines.find((l) => l.includes(refundNote))).toContain(`,Term 2,Nomod,NM-REF-1,-760,-723.81,-36.19,`);
    expect(lines.find((l) => l.startsWith(`${REAL_TODAY},${cancelNote}`))).toMatch(
      new RegExp(`,Nomod,NM-1922,,,,.*,Cancelled · ${cancelledNo} · Wrong amount typed$`),
    );
    expect(lines.find((l) => l.includes(`2027-09-05,${cancelledNo}`))).toMatch(
      new RegExp(`,NM-1922,,,,.*,Cancelled · ${cancelNote}$`),
    );
    await db().execute(sql`delete from export_log where what = 'payments_csv'`);
  });
});
