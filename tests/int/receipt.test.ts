import "./setup";
import { rolesFor } from "./users";
import type { Role } from "@/lib/authz";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aisha, frozenPlan } from "@/tests/factories";
import type { AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { receiptFacts } from "@/lib/db/documents";
import { discount, division, document, documentPrint, feePlan, feePlanLine, institution } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import { contentHash } from "@/lib/documents/letter";
import { readDocument, receiptPdf } from "@/lib/documents/read";
import { buildReceiptSnapshot, type ReceiptSnapshot } from "@/lib/documents/receipt";
import { computeFeePlan } from "@/lib/fees";
import { collectInput } from "@/lib/validators/collection";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { recordPrint } from "@/lib/workflows/collection/print";
import { gradeId, JUNIOR, RLC, RZG, YEAR } from "./forms";
import { clearNumbers } from "./money";

// M12 task 6: the receipt document, its print record and who may read it. Fictional pupils, Aisha's plan.
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m12rec-${Date.now()}`;
const TODAY = "2027-11-15";
const NOW = new Date("2027-11-15T10:00:00+04:00");
const as = (role: Role, institutionIds: string[]): AuthUser => ({
  id: ADMIN_ID,
  ...rolesFor(role, institutionIds),
  isActive: true,
  institutionIds,
});
const COLLECTOR = as("admission_officer", [RLC]);
const OFFICER = as("admission_officer", [RLC]);
const COORDINATOR = as("academic_coordinator", [RLC]);

let div = "";
let trn: string | null;
const made: string[] = [];
async function pupil(label: string) {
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
    with f as (insert into family default values returning id),
    s as (insert into student (family_id, admission_no, full_name, dob, gender, status)
      values ((select id from f), ${`${TAG.toUpperCase()}-${label}`}, ${`${TAG} ${label}`}, '2015-01-01', 'girl', 'active') returning id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status)
    select s.id, ${YEAR}, ${RLC}, ${JUNIOR}, ${g7}, 're_registration', '2027-04-01', ${fp!.id}, 'approved' from s returning id`);
  made.push(r!.id);
  return r!.id;
}
const pay = (enrolmentId: string, amount: number, over: Record<string, unknown> = {}) =>
  collectPayment(
    COLLECTOR,
    collectInput.parse({ enrolmentId, amount, mode: "pos", reference: "004512", receivedOn: TODAY, ...over }),
    TODAY,
    NOW,
  );
const receiptOf = async (r: Awaited<ReturnType<typeof pay>>) => {
  if (!r.ok) throw new Error("payment refused");
  const [d] = await db().select().from(document).where(eq(document.id, r.documentId));
  return d!;
};

beforeAll(async () => {
  [{ trn }] = await db().select({ trn: institution.trn }).from(institution).where(eq(institution.id, RLC));
  await withActor(ADMIN_ID, "test", (tx) =>
    tx.update(institution).set({ trn: "100000000000003" }).where(eq(institution.id, RLC)),
  );
  await clearNumbers(RLC);
  [{ id: div }] = await db()
    .insert(division)
    .values({
      institutionId: RLC,
      academicYearId: YEAR,
      programId: JUNIOR,
      gradeId: await gradeId("GRADE-7"),
      name: TAG,
      capacity: 25,
    })
    .returning();
}, 60_000);

afterAll(async () => {
  const mine = sql`(${sql.join(
    made.map((m) => sql`${m}::uuid`),
    sql`, `,
  )})`;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // money rows and documents are insert-only
    await tx.execute(
      sql`delete from document_print where document_id in (select id from document where enrolment_id in ${mine})`,
    );
    await tx.execute(sql`delete from document where enrolment_id in ${mine}`);
    await tx.execute(sql`delete from term_entry where enrolment_id in ${mine}`);
    await tx.execute(sql`delete from payment where enrolment_id in ${mine}`);
    await tx.execute(sql`create temp table gone on commit drop as
      select student_id, fee_plan_id from enrolment where id in ${mine}`);
    await tx.execute(sql`delete from enrolment where id in ${mine}`);
    await tx.execute(sql`delete from student where id in (select student_id from gone)`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from discount where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from fee_plan where id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from division where id = ${div}`);
  });
  await clearNumbers(RLC);
  await withActor(ADMIN_ID, "test", (tx) => tx.update(institution).set({ trn }).where(eq(institution.id, RLC)));
});

describe("the receipt document (plan M12 decision 9)", () => {
  it("collectPayment writes exactly one receipt: version 1, reason payment, the snapshot and its hash", async () => {
    const id = await pupil("A");
    await pay(id, 3317, { receivedOn: "2027-04-10" });
    await pay(id, 2000, { receivedOn: "2027-09-05", reference: "POS-2" });
    const d = await receiptOf(await pay(id, 1622));
    expect(await db().select().from(document).where(eq(document.paymentId, d.paymentId!))).toHaveLength(1);
    expect(d).toMatchObject({
      enrolmentId: id,
      kind: "receipt",
      version: 1,
      reason: "payment",
      templateVersion: "receipt-v2",
    });
    expect(d.contentHash).toMatch(/^[0-9a-f]{64}$/); // of the snapshot as built; jsonb reorders keys on the way back
    const snap = d.snapshot as ReceiptSnapshot;
    expect(snap.vat).toEqual({ before: "1,544.76", vat: "77.24", total: "1,622.00" });
    expect(snap.terms.map((t) => [t.n, t.total, t.totalPaid, t.pending])).toEqual([[2, "3,622", "3,622", "0"]]);
    expect(snap.terms[0]!.payments.map((p) => p.amount)).toEqual(["2,000", "1,622"]);
  });

  it("a fee line saved after the payment leaves the receipt's snapshot and hash as they were", async () => {
    const id = await pupil("B");
    const d = await receiptOf(await pay(id, 1000));
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      await tx.execute(sql`update fee_plan_line set amount = amount + 50
        where kind = 'adhoc' and fee_plan_id = (select fee_plan_id from enrolment where id = ${id})`);
    });
    const [again] = await db().select().from(document).where(eq(document.id, d.id));
    expect(again).toMatchObject({ snapshot: d.snapshot, contentHash: d.contentHash });
    // the live facts did move, so a rebuild would differ: the stored snapshot is what keeps the receipt
    const rebuilt = buildReceiptSnapshot(await receiptFacts(db(), d.paymentId!));
    expect(contentHash(rebuilt)).not.toBe(d.contentHash);
  });
});

describe("printing a receipt (decision 11)", () => {
  it("the first serve records one print and is the original; the next is a COPY; the PDF renders both ways", async () => {
    const d = await receiptOf(await pay(await pupil("C"), 500));
    const copyOf = async (copy: boolean) => ({ copy });
    expect(await recordPrint(COLLECTOR, d.id, "print", copyOf)).toEqual({ copy: false });
    expect(await recordPrint(COLLECTOR, d.id, "download", copyOf)).toEqual({ copy: true });
    const prints = await db().select().from(documentPrint).where(eq(documentPrint.documentId, d.id));
    expect(prints.map((p) => p.via).sort()).toEqual(["download", "print"]);
    for (const copy of [false, true]) {
      const pdf = await receiptPdf(d.snapshot as ReceiptSnapshot, d.templateVersion, copy);
      expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    }
    await expect(receiptPdf(d.snapshot as ReceiptSnapshot, "receipt-v0", false)).rejects.toThrow();
    // the document row itself never changed
    expect((await db().select().from(document).where(eq(document.id, d.id)))[0]!.contentHash).toBe(d.contentHash);
  });

  it("two first requests at once give one original", async () => {
    const d = await receiptOf(await pay(await pupil("D"), 500));
    const copyOf = async (copy: boolean) => copy;
    const rs = await Promise.all([
      recordPrint(COLLECTOR, d.id, "print", copyOf),
      recordPrint(OFFICER, d.id, "download", copyOf),
    ]);
    expect(rs.sort()).toEqual([false, true]);
  });

  it("a render that fails records no print, so the next try is still the original", async () => {
    const d = await receiptOf(await pay(await pupil("P"), 500));
    await expect(
      recordPrint(COLLECTOR, d.id, "print", async () => {
        throw new Error("storage down");
      }),
    ).rejects.toThrow("storage down");
    expect(await db().select().from(documentPrint).where(eq(documentPrint.documentId, d.id))).toHaveLength(0);
    expect(await recordPrint(COLLECTOR, d.id, "print", async (copy) => copy)).toBe(false);
  });
});

describe("who reads a receipt (decision 12)", () => {
  it("the officer, the accountant and super admin do; the coordinator and another centre's accountant get null", async () => {
    const d = await receiptOf(await pay(await pupil("E"), 500));
    expect(await readDocument(COLLECTOR, d.id)).toMatchObject({ id: d.id });
    expect(await readDocument(as("accountant", [RLC]), d.id)).toMatchObject({ id: d.id });
    expect(await readDocument(as("super_admin", []), d.id)).toMatchObject({ id: d.id });
    expect(await readDocument(COORDINATOR, d.id)).toBeNull();
    expect(await readDocument(as("accountant", [RZG]), d.id)).toBeNull();
    expect(await readDocument({ ...COLLECTOR, isActive: false }, d.id)).toBeNull();
    expect(await readDocument(COLLECTOR, "not-a-uuid")).toBeNull();
  });

  it("the officer reads it before and after a division is set, as does the accountant", async () => {
    const id = await pupil("F");
    const d = await receiptOf(await pay(id, 500));
    expect(await readDocument(OFFICER, d.id)).toMatchObject({ id: d.id });
    await db().execute(sql`update enrolment set division_id = ${div}, status = 'enrolled' where id = ${id}`);
    expect(await readDocument(OFFICER, d.id)).toMatchObject({ id: d.id }); // changed: was null once a division is set
    expect(await readDocument(as("accountant", [RLC]), d.id)).toMatchObject({ id: d.id });
  });

  it("the letter and the card keep their own rules: the coordinator reads the card only (ADR-067)", async () => {
    const id = await pupil("G");
    const ids: string[] = [];
    for (const kind of ["admission_letter", "id_card"] as const) {
      const [d] = await db()
        .insert(document)
        .values({
          enrolmentId: id,
          kind,
          version: 1,
          snapshot: {},
          contentHash: "x",
          templateVersion: "t",
          reason: kind === "id_card" ? "allocation" : "approval",
        })
        .returning({ id: document.id });
      ids.push(d!.id);
    }
    for (const docId of ids) {
      expect(await readDocument(OFFICER, docId)).toMatchObject({ id: docId });
      expect(await readDocument(as("accountant", [RLC]), docId)).toBeNull(); // neither permission, as before
    }
    const [letter, card] = ids as [string, string];
    expect(await readDocument(COORDINATOR, letter)).toBeNull();
    expect(await readDocument(COORDINATOR, card)).toMatchObject({ id: card });
  });
});
