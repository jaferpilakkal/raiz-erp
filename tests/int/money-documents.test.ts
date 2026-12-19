import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { daniel, frozenPlan, ten } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { studentFees } from "@/lib/db/collection";
import { document, documentPrint, enrolment, feePlan, feePlanLine, institution, payment } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { computeFeePlan } from "@/lib/fees";
import { collectInput, feeLinesInput, refundInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { saveFeeLines } from "@/lib/workflows/collection/fees";
import { cancelReceipt, carryOverpaid, refundOverpaid } from "@/lib/workflows/collection/money";
import { recordPrint } from "@/lib/workflows/collection/print";
import { cancelInput } from "@/lib/validators/collection";
import { cancelledStamp, moneyPdf, readDocument } from "@/lib/documents/read";
import { contentHash } from "@/lib/documents/letter";
import type { ReceiptSnapshot } from "@/lib/documents/receipt";
import { areaId, BUDS, gradeId, RLC, RZG, YEAR_RZG } from "./forms";
import { assertMoneyHeld } from "./money";

// M14 task 6: serving the refund letter, credit notes and a cancelled receipt; a receipt after a carry. Daniel (KG-1, Al Wathba).
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m14mdoc-${Date.now()}`;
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

const COORDINATOR = as("academic_coordinator", [RZG]);
const docsOf = (enrolmentId: string, kind: string) =>
  db()
    .select()
    .from(document)
    .where(eq(document.enrolmentId, enrolmentId))
    .then((r) => r.filter((d) => d.kind === kind));

describe("a cancelled receipt renders CANCELLED (plan M14 decision 6)", () => {
  it("draws the stamp with the credit-note number at render; the stored snapshot and hash never change", async () => {
    const id = await daniel1("C1");
    const paid = await pay(id, 1000, "2027-04-10");
    if (!paid.ok) throw new Error("payment refused");
    const [receipt] = await docsOf(id, "receipt");
    expect(await cancelledStamp(paid.paymentId)).toBeNull();
    const before = await moneyPdf(receipt!, false);

    const r = await cancelReceipt(
      SUPER,
      cancelInput.parse({ paymentId: paid.paymentId, reason: "Typed twice" }),
      "2027-11-16",
    );
    if (!r.ok) throw new Error("cancel refused");
    expect(await cancelledStamp(paid.paymentId)).toEqual({ creditNoteNo: r.creditNoteNo });
    const after = await moneyPdf(receipt!, false);
    expect(after.pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(after.pdf.length).toBeGreaterThan(before.pdf.length); // the stamp is drawn

    const [again] = await docsOf(id, "receipt");
    expect(again).toMatchObject({ snapshot: receipt!.snapshot, contentHash: receipt!.contentHash, version: 1 });
    expect(contentHash(again!.snapshot as ReceiptSnapshot)).toBeTruthy();
    const [p] = await db().select().from(payment).where(eq(payment.id, paid.paymentId));
    expect(p!.receiptNo).toBe((receipt!.snapshot as ReceiptSnapshot).invoiceNo); // the number is kept
    // the credit note of the cancellation is served too, under the same rule
    const [note] = await docsOf(id, "credit_note");
    expect((await moneyPdf(note!, false)).name).toBe(`credit-note-${r.creditNoteNo}.pdf`);
  }, 60_000);
});

describe("serving a refund letter and a credit note (decision 6)", () => {
  it("the first serve is the original, the second says COPY; the coordinator reads neither", async () => {
    const id = await overpaidDaniel("S1");
    expect(await doRefund(id)).toMatchObject({ ok: true });
    const letter = (await docsOf(id, "refund_letter"))[0]!;
    const note = (await docsOf(id, "credit_note"))[0]!;
    for (const d of [letter, note]) {
      const copies: boolean[] = [];
      const serve = (via: "print" | "download") =>
        recordPrint(COLLECTOR, d.id, via, async (copy) => {
          copies.push(copy);
          return moneyPdf(d, copy);
        });
      const first = await serve("print");
      await serve("download");
      expect(copies).toEqual([false, true]);
      expect(first.pdf.subarray(0, 4).toString()).toBe("%PDF");
      expect(first.name).toMatch(/^(refund-letter|credit-note)-RZG-CN-2027-\d{4}\.pdf$/);
      const prints = await db().select().from(documentPrint).where(eq(documentPrint.documentId, d.id));
      expect(prints.map((p) => p.via).sort()).toEqual(["download", "print"]);
      expect(await readDocument(SUPER, d.id)).toMatchObject({ id: d.id });
      expect(await readDocument(COLLECTOR, d.id)).toMatchObject({ id: d.id });
      expect(await readDocument(COORDINATOR, d.id)).toBeNull();
      expect(await readDocument(as("accountant", [RLC]), d.id)).toBeNull();
      const [still] = await db().select().from(document).where(eq(document.id, d.id));
      expect(still!.contentHash).toBe(d.contentHash); // serving never changes the document
    }
  }, 60_000);
});

describe("a receipt issued after a carry (decision 7)", () => {
  it("lists Carried from Term 2 and adds up; the earlier receipt is untouched", async () => {
    const id = await overpaidDaniel("K1");
    const [earlierReceipt] = (await docsOf(id, "receipt")).filter(
      (d) => (d.snapshot as ReceiptSnapshot).terms[0]!.n === 2,
    );
    expect(await carryOverpaid(COLLECTOR, { enrolmentId: id, term: 2, amount: 760 })).toMatchObject({ ok: true });
    const r = await pay(id, 1000, "2027-11-15");
    if (!r.ok) throw new Error("payment refused");
    const receipt = (await db().select().from(document).where(eq(document.paymentId, r.paymentId)))[0]!;
    const t = (receipt.snapshot as ReceiptSnapshot).terms.find((x) => x.n === 3)!;
    expect(t.payments.map((p) => [p.mode, p.amount])).toEqual([
      ["Carried from Term 2", "760"],
      ["POS · POS-1", "1,000"],
    ]);
    expect(t).toMatchObject({ total: "2,940", totalPaid: "1,760", pending: "1,180" });
    // Term 2 entries now net 3,160 (3,920 - 760 carried), the year paid counts all kinds
    expect((receipt.snapshot as ReceiptSnapshot).year.paid).toBe("8,760"); // 3,840 + 3,920 - 760 + 760 + 1,000
    const [still] = await db().select().from(document).where(eq(document.id, earlierReceipt!.id));
    expect(still).toMatchObject({ snapshot: earlierReceipt!.snapshot, contentHash: earlierReceipt!.contentHash });
    await assertMoneyHeld(id);
  }, 60_000);
});
