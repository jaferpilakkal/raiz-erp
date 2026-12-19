import "./setup";
import { eq, ne, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { document, enrolment, institution, payment, refund, refundRequest, termEntry } from "@/lib/db/schema";
import { broken } from "./forms";

// M14 task 1: refund's own guards and the new term_entry / document keys, written straight at the database.
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `M14S-${Date.now()}`;
let enr: typeof enrolment.$inferSelect;
let n = 0;

const refused = async (write: Promise<unknown>) => {
  try {
    await write;
    return "";
  } catch (e) {
    return (e as { cause?: { message?: string } }).cause?.message ?? String(e);
  }
};
const ref = (over: Partial<typeof refund.$inferInsert> = {}) => ({
  enrolmentId: enr.id,
  institutionId: enr.institutionId,
  academicYearId: enr.academicYearId,
  term: 2,
  amount: 100,
  refundedOn: "2026-01-01",
  mode: "pos" as const,
  reference: "POS-9",
  reason: "Paid twice",
  creditNoteNo: `${TAG}-CN-${++n}`,
  beforeVatFils: 9524,
  vatFils: 476,
  createdBy: ADMIN,
  ...over,
});
const insertRefund = async (over: Partial<typeof refund.$inferInsert> = {}) =>
  (await db().insert(refund).values(ref(over)).returning())[0];
const insertPayment = async () =>
  (
    await db()
      .insert(payment)
      .values({
        enrolmentId: enr.id,
        institutionId: enr.institutionId,
        academicYearId: enr.academicYearId,
        amount: 1000,
        receivedOn: "2026-01-01",
        mode: "pos",
        reference: "POS-1",
        receiptNo: `${TAG}-R-${++n}`,
        beforeVatFils: 95238,
        vatFils: 4762,
        createdBy: ADMIN,
      })
      .returning()
  )[0];
const entry = (v: Partial<typeof termEntry.$inferInsert>) =>
  broken(
    db()
      .insert(termEntry)
      .values({ enrolmentId: enr.id, createdBy: ADMIN, term: 2, amount: -5, kind: "refund", ...v }),
  );
const doc = (v: Partial<typeof document.$inferInsert>) =>
  broken(
    db()
      .insert(document)
      .values({
        enrolmentId: enr.id,
        kind: "refund_letter",
        version: 1,
        snapshot: {},
        contentHash: "h",
        templateVersion: "refund-letter-v1",
        reason: "refund",
        ...v,
      }),
  );

beforeAll(async () => {
  [enr] = await db().select().from(enrolment).orderBy(enrolment.id).limit(1);
});
afterAll(async () => {
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // money rows are insert-only by trigger
    await tx.execute(
      sql`delete from document where enrolment_id = ${enr.id} and kind in ('refund_letter', 'credit_note')`,
    );
    await tx.execute(sql`delete from term_entry where enrolment_id = ${enr.id}`); // the seed has none
    await tx.execute(sql`delete from payment where receipt_no like ${TAG + "%"}`);
    await tx.execute(sql`delete from refund_request where enrolment_id = ${enr.id}`); // the seed has none
    await tx.execute(sql`delete from refund where credit_note_no like ${TAG + "%"}`);
  });
});

describe("refund", () => {
  it("refuses what the checks name", async () => {
    const ins = (over: Partial<typeof refund.$inferInsert>) => broken(db().insert(refund).values(ref(over)));
    expect(await ins({})).toBe("");
    expect(await ins({ mode: "cash", reference: null })).toBe("");
    expect(await ins({ mode: "pos", reference: " " })).toBe("refund_reference");
    expect(await ins({ reason: "  " })).toBe("refund_reason");
    expect(await ins({ term: 4 })).toBe("refund_term");
    expect(await ins({ amount: 0, beforeVatFils: 0, vatFils: 0 })).toBe("refund_amount");
    expect(await ins({ vatFils: 475 })).toBe("refund_vat");
    const a = await insertRefund();
    expect(await ins({ creditNoteNo: a.creditNoteNo })).toBe("issued_number_pk");
    expect(await ins({ enrolmentId: "00000000-0000-4000-8000-000000000000" })).toBe("refund_enrolment_fk");
  });

  it("never takes the credit-note number of a cancelled receipt, nor a receipt a refund's (DR-24)", async () => {
    const cancel = (id: string, creditNoteNo: string) =>
      db()
        .update(payment)
        .set({ cancelledAt: new Date(), cancelledBy: ADMIN, cancelReason: "Paid twice", creditNoteNo })
        .where(eq(payment.id, id));
    const [p, q] = [await insertPayment(), await insertPayment()];
    expect(await broken(cancel(p.id, `${TAG}-CN-P`))).toBe("");
    expect(
      await broken(
        db()
          .insert(refund)
          .values(ref({ creditNoteNo: `${TAG}-CN-P` })),
      ),
    ).toBe("issued_number_pk");
    const r = await insertRefund();
    expect(await broken(cancel(q.id, r.creditNoteNo))).toBe("issued_number_pk");
  });

  it("is never changed, deleted or truncated", async () => {
    const r = await insertRefund();
    expect(await refused(db().update(refund).set({ amount: 1 }).where(eq(refund.id, r.id)))).toContain("are kept");
    expect(await refused(db().delete(refund).where(eq(refund.id, r.id)))).toContain("are kept");
    expect(await refused(db().execute(sql`truncate table refund cascade`))).toContain("are kept");
  });

  it("is audited, and the Data API roles hold nothing and read nothing", async () => {
    const r = await insertRefund();
    const logs = await db().execute<{ action: string }>(
      sql`select action from change_log where table_name = 'refund' and row_id = ${r.id}`,
    );
    expect(logs.map((l) => l.action)).toEqual(["insert"]);
    const g = await db().execute<{ n: number }>(sql`select count(*)::int n from information_schema.role_table_grants
      where grantee in ('anon', 'authenticated') and table_name = 'refund'`);
    expect(g[0].n).toBe(0);
    const rls = await db().execute<{ on: boolean }>(
      sql`select relrowsecurity as on from pg_class where oid = 'public.refund'::regclass`,
    );
    expect(rls[0].on).toBe(true);
    const pol = await db().execute<{ n: number }>(
      sql`select count(*)::int n from pg_policies where tablename = 'refund'`,
    );
    expect(pol[0].n).toBe(0);
  });
});

describe("refund_request (the owner's changes of 8 Dec 2026)", () => {
  const ask = (over: Partial<typeof refundRequest.$inferInsert> = {}) =>
    broken(
      db()
        .insert(refundRequest)
        .values({
          enrolmentId: enr.id,
          institutionId: enr.institutionId,
          academicYearId: enr.academicYearId,
          term: 3,
          amount: 100,
          reason: "Paid twice",
          requestedBy: ADMIN,
          ...over,
        }),
    );

  it("refuses what the checks name, a second pending request for a term, and a half-made decision", async () => {
    expect(await ask({ term: 1 })).toBe("");
    expect(await ask({ term: 1 })).toBe("refund_request_one_pending");
    expect(await ask({ term: 4 })).toBe("refund_request_term");
    expect(await ask({ amount: 0 })).toBe("refund_request_amount");
    expect(await ask({ reason: " " })).toBe("refund_request_reason");
    expect(await ask({ enrolmentId: "00000000-0000-4000-8000-000000000000" })).toBe("refund_request_enrolment_fk");
    // another institution than the child's
    const [elsewhere] = await db().select().from(institution).where(ne(institution.id, enr.institutionId)).limit(1);
    expect(await ask({ institutionId: elsewhere!.id })).toBe("refund_request_enrolment_fk");

    const r = await insertRefund();
    const by = { decidedBy: ADMIN, decidedAt: new Date() };
    const no = "refund_request_decision";
    expect(await ask({ decidedBy: ADMIN })).toBe(no); // pending, yet decided by someone
    expect(await ask({ status: "approved", ...by })).toBe(no); // approved without its refund
    expect(await ask({ status: "approved", ...by, refundId: r.id, declineReason: "No" })).toBe(no);
    expect(await ask({ status: "approved", decidedAt: new Date(), refundId: r.id })).toBe(no); // by nobody
    expect(await ask({ status: "declined", ...by })).toBe(no); // declined without a reason
    expect(await ask({ status: "declined", ...by, declineReason: " " })).toBe(no);
    expect(await ask({ status: "declined", ...by, declineReason: "No", refundId: r.id })).toBe(no);
    expect(await ask({ status: "declined", decidedBy: ADMIN, declineReason: "No" })).toBe(no); // no date

    // whole decisions go in, and a decided request does not block the next one for the term
    expect(await ask({ status: "approved", ...by, refundId: r.id })).toBe("");
    expect(await ask({ status: "declined", ...by, declineReason: "Carry it instead" })).toBe("");
    expect(await ask({})).toBe("");
    expect(await ask({})).toBe("refund_request_one_pending");
    // an approved request names a refund of its own enrolment
    const [other] = await db().select().from(enrolment).orderBy(enrolment.id).offset(1).limit(1);
    expect(
      await ask({
        enrolmentId: other.id,
        institutionId: other.institutionId,
        academicYearId: other.academicYearId,
        status: "approved",
        ...by,
        refundId: r.id,
      }),
    ).toBe("refund_request_refund_fk");
  });

  it("is audited when asked and when decided, once, and the Data API roles hold nothing and read nothing", async () => {
    const [q] = await db()
      .insert(refundRequest)
      .values({
        enrolmentId: enr.id,
        institutionId: enr.institutionId,
        academicYearId: enr.academicYearId,
        term: 2,
        amount: 5,
        reason: "Paid twice",
        requestedBy: ADMIN,
      })
      .returning();
    const set = (v: Partial<typeof refundRequest.$inferInsert>) =>
      db().update(refundRequest).set(v).where(eq(refundRequest.id, q.id));
    const declined = {
      status: "declined" as const,
      decidedBy: ADMIN,
      decidedAt: new Date(),
      declineReason: "Carry it",
    };
    const once = "decided once";
    expect(await refused(set({ ...declined, amount: 6 }))).toContain(once); // what was asked never changes
    await set(declined);
    const pending = { status: "pending" as const, decidedBy: null, decidedAt: null, declineReason: null };
    expect(await refused(set(pending))).toContain(once); // not back to pending
    expect(await refused(set({ declineReason: "Another reason" }))).toContain(once);
    const logs = await db().execute<{ action: string }>(
      sql`select action from change_log where table_name = 'refund_request' and row_id = ${q.id} order by id`,
    );
    expect(logs.map((l) => l.action)).toEqual(["insert", "update"]);
    const g = await db().execute<{ n: number }>(sql`select count(*)::int n from information_schema.role_table_grants
      where grantee in ('anon', 'authenticated') and table_name = 'refund_request'`);
    expect(g[0].n).toBe(0);
    const rls = await db().execute<{ on: boolean }>(
      sql`select relrowsecurity as on from pg_class where oid = 'public.refund_request'::regclass`,
    );
    expect(rls[0].on).toBe(true);
    const pol = await db().execute<{ n: number }>(
      sql`select count(*)::int n from pg_policies where tablename = 'refund_request'`,
    );
    expect(pol[0].n).toBe(0);
  });
});

describe("term_entry keys", () => {
  it("each kind names only its own key", async () => {
    const r = await insertRefund();
    const p = await insertPayment();
    const c = crypto.randomUUID();
    expect(await entry({ kind: "refund", refundId: r.id })).toBe("");
    expect(await entry({ kind: "refund", refundId: null })).toBe("term_entry_key");
    expect(await entry({ kind: "refund", refundId: r.id, paymentId: p.id })).toBe("term_entry_key");
    expect(await entry({ kind: "refund", refundId: r.id, carryId: c })).toBe("term_entry_key");
    expect(await entry({ kind: "payment", paymentId: p.id, refundId: r.id, amount: 5 })).toBe("term_entry_key");
    expect(await entry({ kind: "cancellation", paymentId: null })).toBe("term_entry_key");
    expect(await entry({ kind: "carry_out", carryId: null })).toBe("term_entry_key");
    expect(await entry({ kind: "carry_in", carryId: c, paymentId: p.id, amount: 5 })).toBe("term_entry_key");
  });

  it("a refund is one entry", async () => {
    const r = await insertRefund();
    expect(await entry({ kind: "refund", refundId: r.id })).toBe("");
    expect(await entry({ kind: "refund", refundId: r.id })).toBe("term_entry_refund_once");
  });

  it("a carry is one out and one in", async () => {
    const c = crypto.randomUUID();
    expect(await entry({ kind: "carry_out", carryId: c })).toBe("");
    expect(await entry({ kind: "carry_out", carryId: c })).toBe("term_entry_carry_kind");
    expect(await entry({ kind: "carry_in", carryId: c, term: 3, amount: 5 })).toBe("");
    expect(await entry({ kind: "carry_in", carryId: c, term: 3, amount: 5 })).toBe("term_entry_carry_kind");
  });
});

describe("document keys", () => {
  it("a refund letter needs its refund, one per refund, and the refund's own student", async () => {
    const r = await insertRefund();
    expect(await doc({ refundId: null })).toBe("document_refund_letter");
    expect(await doc({ refundId: r.id })).toBe("");
    expect(await doc({ refundId: r.id })).toBe("document_refund_kind");
    const [other] = await db().select().from(enrolment).orderBy(enrolment.id).offset(1).limit(1);
    // a fresh refund: r already has its letter, so the unique index would fire before the key
    const r2 = await insertRefund();
    expect(await doc({ refundId: r2.id, enrolmentId: other.id })).toBe("document_refund_fk");
  });

  it("a credit note has exactly one of payment_id and refund_id", async () => {
    const r = await insertRefund();
    const p = await insertPayment();
    const cn = { kind: "credit_note" as const, templateVersion: "credit-note-v1" };
    expect(await doc({ ...cn })).toBe("document_credit_note_key");
    expect(await doc({ ...cn, paymentId: p.id, refundId: r.id })).toBe("document_credit_note_key");
    expect(await doc({ ...cn, refundId: r.id })).toBe("");
    expect(await doc({ ...cn, paymentId: p.id })).toBe("");
  });

  it("every kind names what it is about and nothing else (DR-72)", async () => {
    const [r, p] = [await insertRefund(), await insertPayment()];
    expect(await doc({ kind: "receipt", paymentId: p.id, refundId: r.id })).toBe("document_receipt_payment");
    expect(await doc({ kind: "refund_letter", paymentId: p.id, refundId: r.id })).toBe("document_refund_letter");
    for (const kind of ["admission_letter", "id_card", "ot_card"] as const) {
      expect(await doc({ kind, version: 99, paymentId: p.id }), kind).toBe("document_no_money");
      expect(await doc({ kind, version: 99, refundId: r.id }), kind).toBe("document_no_money");
    }
  });
});
