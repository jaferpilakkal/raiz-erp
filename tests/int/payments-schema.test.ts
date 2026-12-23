import "./setup";
import { eq, ne, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { document, documentPrint, enrolment, payment, termEntry } from "@/lib/db/schema";
import { broken, OLD_YEAR, RLC, YEAR } from "./forms";
import { cancelPayment, insertPayment } from "./money";

// M12 task 2: the payment tables' own guards (ADR-026), written straight at the database with fictional values.
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `M12S-${Date.now()}`;
const RZG = "11111111-1111-4111-8111-111111111111";
let enr: typeof enrolment.$inferSelect;
let n = 0;
let madeFamily: string | undefined;

const pay = (over: Partial<typeof payment.$inferInsert> = {}) => ({
  enrolmentId: enr.id,
  institutionId: enr.institutionId,
  academicYearId: enr.academicYearId,
  amount: 1000,
  receivedOn: "2026-01-01",
  mode: "pos" as const,
  reference: "POS-1",
  receiptNo: `${TAG}-${++n}`,
  beforeVatFils: 95238,
  vatFils: 4762,
  createdBy: ADMIN,
  ...over,
});
const insert = (over: Partial<typeof payment.$inferInsert> = {}) => insertPayment(pay(over));
/** The message a write is refused with ("" when it succeeds); a trigger's has no constraint name. */
const refused = async (write: Promise<unknown>) => {
  try {
    await write;
    return "";
  } catch (e) {
    return (e as { cause?: { message?: string } }).cause?.message ?? String(e);
  }
};
const cancel = (id: string, credit = `${TAG}-CN-${++n}`) =>
  cancelPayment(id, { cancelledBy: ADMIN, cancelReason: "Paid twice", creditNoteNo: credit });

beforeAll(async () => {
  [enr] = await db()
    .select()
    .from(enrolment)
    .where(eq(enrolment.academicYearId, OLD_YEAR))
    .orderBy(enrolment.id)
    .limit(1);
});

afterAll(async () => {
  // money rows are never deleted (triggers); a test's own fictional ones go, with triggers off
  const mine = sql`(select id from payment where receipt_no like ${TAG + "%"})`;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(
      sql`delete from document_print where document_id in (select id from document where payment_id in ${mine})`,
    );
    await tx.execute(sql`delete from document where payment_id in ${mine}`);
    if (madeFamily) await tx.execute(sql`delete from family where id = ${madeFamily}`);
    // the seed has none
    await tx.execute(sql`delete from term_entry where enrolment_id = ${enr.id} or payment_id in ${mine}`);
    await tx.execute(sql`delete from payment where receipt_no like ${TAG + "%"}`);
  });
});

describe("payment", () => {
  it("refuses what the checks name", async () => {
    const ins = (over: Partial<typeof payment.$inferInsert>) => broken(insert(over));
    expect(await ins({ mode: "pos", reference: null })).toBe("payment_reference");
    expect(await ins({ mode: "pos", reference: "  " })).toBe("payment_reference");
    expect(await ins({ mode: "other", note: null })).toBe("payment_note");
    expect(await ins({ amount: 0, beforeVatFils: 0, vatFils: 0 })).toBe("payment_amount");
    expect(await ins({ amount: 10_000_000, beforeVatFils: 950_000_000, vatFils: 50_000_000 })).toBe("payment_amount");
    expect(await ins({ receivedOn: "2999-01-01" })).toBe("payment_received_on");
    expect(await ins({ vatFils: 4761 })).toBe("payment_vat");
    expect(await ins({ beforeVatFils: null, vatFils: null })).toBe("payment_vat");
    expect(await ins({ imported: true })).toBe("payment_vat");
    expect(await ins({ cancelledBy: ADMIN })).toBe("payment_cancelled_together");
  });

  it("accepts cash without a reference, other with a note, and an imported one without fils or reference", async () => {
    const ins = (over: Partial<typeof payment.$inferInsert>) => broken(insert(over));
    expect(await ins({ mode: "cash", reference: null })).toBe("");
    expect(await ins({ mode: "other", note: "Cheque 12" })).toBe("");
    expect(await ins({ imported: true, reference: null, beforeVatFils: null, vatFils: null })).toBe("");
  });

  it("payment_cancelled_together: an imported payment is cancelled with no credit note, a normal one needs one (M16 Q7)", async () => {
    const off = (id: string, creditNoteNo: string | null) =>
      cancelPayment(id, { cancelledBy: ADMIN, cancelReason: "Typing mistake", creditNoteNo });
    const imp = () => insert({ imported: true, reference: null, beforeVatFils: null, vatFils: null });
    // an imported one cannot carry a credit note of ours
    const a = await imp();
    expect(await broken(off(a.id, `${TAG}-CN-I`))).toBe("payment_cancelled_together");
    expect(await refused(off(a.id, null))).toBe("");
    // a normal one still needs its number
    const b = await insert();
    expect(await broken(off(b.id, null))).toBe("payment_cancelled_together");
    expect(await refused(off(b.id, `${TAG}-CN-N`))).toBe("");
    // the other columns still go together
    const c = await imp();
    expect(
      await broken(db().update(payment).set({ creditNoteNo: null, cancelledBy: ADMIN }).where(eq(payment.id, c.id))),
    ).toBe("payment_cancelled_together");
  });

  it("refuses a repeated receipt or credit note number, and an institution or year other than the enrolment's", async () => {
    const ins = (over: Partial<typeof payment.$inferInsert>) => broken(insert(over));
    const a = await insert();
    expect(await ins({ receiptNo: a.receiptNo })).toBe("payment_receipt_no_unique");
    const b = await insert();
    await cancel(a.id, `${TAG}-CN-X`);
    expect(await broken(cancel(b.id, `${TAG}-CN-X`))).toBe("issued_number_pk");
    expect(await ins({ institutionId: enr.institutionId === RLC ? RZG : RLC })).toBe("payment_enrolment_fk");
    expect(await ins({ academicYearId: enr.academicYearId === YEAR ? OLD_YEAR : YEAR })).toBe("payment_enrolment_fk");
  });

  it("the other institution may use the same receipt number (A6)", async () => {
    const other = enr.institutionId === RLC ? RZG : RLC;
    const [theirs] = await db().select().from(enrolment).where(eq(enrolment.institutionId, other)).limit(1);
    const a = await insert();
    const same = { enrolmentId: theirs.id, institutionId: other, academicYearId: theirs.academicYearId };
    expect(await broken(insert({ ...same, receiptNo: a.receiptNo }))).toBe("");
  });

  it("is never inserted already cancelled, and never truncated", async () => {
    const done = {
      cancelledAt: new Date(),
      cancelledBy: ADMIN,
      cancelReason: "Paid twice",
      creditNoteNo: `${TAG}-CN-Z`,
    };
    expect(await refused(db().insert(payment).values(pay(done)))).toContain("never inserted cancelled");
    expect(
      await refused(
        db()
          .insert(payment)
          .values(pay({ cancelledAt: new Date() })),
      ),
    ).toContain("never inserted");
    for (const t of ["payment", "term_entry", "document_print"])
      expect(await refused(db().execute(sql.raw(`truncate table ${t} cascade`)))).toContain("are kept");
  });

  it("is never deleted or changed, except one cancellation set once", async () => {
    const p = await insert();
    const kept = "payments are kept";
    expect(await refused(db().delete(payment).where(eq(payment.id, p.id)))).toContain(kept);
    expect(await refused(db().update(payment).set({ amount: 999 }).where(eq(payment.id, p.id)))).toContain(kept);
    expect(await refused(db().update(payment).set({ note: "later" }).where(eq(payment.id, p.id)))).toContain(kept);
    // a cancellation that also changes another column is refused
    const both = db()
      .update(payment)
      .set({ amount: 5, cancelledAt: new Date(), cancelledBy: ADMIN, cancelReason: "x", creditNoteNo: `${TAG}-CN-Y` })
      .where(eq(payment.id, p.id));
    expect(await refused(both)).toContain(kept);
    expect(await refused(cancel(p.id))).toBe("");
    expect(await refused(cancel(p.id))).toContain(kept);
    expect(await refused(db().update(payment).set({ cancelReason: "other" }).where(eq(payment.id, p.id)))).toContain(
      kept,
    );
    const [row] = await db().select().from(payment).where(eq(payment.id, p.id));
    expect(row.cancelReason).toBe("Paid twice");
  });
});

describe("term_entry, document and document_print", () => {
  it("term_entry has its checks and refuses update and delete", async () => {
    const p = await insert();
    const e = { enrolmentId: enr.id, createdBy: ADMIN };
    const ins = (v: Partial<typeof termEntry.$inferInsert>) =>
      broken(
        db()
          .insert(termEntry)
          .values({ ...e, term: 1, amount: 5, kind: "payment", paymentId: p.id, ...v }),
      );
    expect(await ins({ term: 4 })).toBe("term_entry_term");
    expect(await ins({ amount: 0 })).toBe("term_entry_amount");
    expect(await ins({ paymentId: null })).toBe("term_entry_key");
    const [other] = await db().select().from(enrolment).where(ne(enrolment.id, enr.id)).limit(1);
    expect(await ins({ enrolmentId: other.id })).toBe("term_entry_payment_fk"); // another student's payment
    const [t] = await db().select().from(termEntry).where(eq(termEntry.paymentId, p.id));
    expect(await refused(db().update(termEntry).set({ amount: 6 }).where(eq(termEntry.id, t.id)))).toContain(
      "are kept",
    );
    expect(await refused(db().delete(termEntry).where(eq(termEntry.id, t.id)))).toContain("are kept");
  });

  it("a receipt needs its payment and is unique per payment; document_print refuses update and delete", async () => {
    const p = await insert();
    const d = {
      enrolmentId: enr.id,
      kind: "receipt" as const,
      version: 1,
      snapshot: {},
      contentHash: "h",
      templateVersion: "receipt-v1",
      reason: "payment" as const,
    };
    expect(await broken(db().insert(document).values(d))).toBe("document_receipt_payment");
    // another student's payment is refused: the document's student and the payment's must be the same
    const [other] = await db().select().from(enrolment).where(ne(enrolment.id, enr.id)).limit(1);
    expect(
      await broken(
        db()
          .insert(document)
          .values({ ...d, enrolmentId: other.id, paymentId: p.id }),
      ),
    ).toBe("document_payment_fk");
    const [doc] = await db()
      .insert(document)
      .values({ ...d, paymentId: p.id })
      .returning();
    expect(
      await broken(
        db()
          .insert(document)
          .values({ ...d, paymentId: p.id }),
      ),
    ).toBe("document_payment_kind");
    const [pr] = await db()
      .insert(documentPrint)
      .values({ documentId: doc.id, via: "print", printedBy: ADMIN })
      .returning();
    const set = db().update(documentPrint).set({ via: "download" }).where(eq(documentPrint.id, pr.id));
    expect(await refused(set)).toContain("are kept");
    expect(await refused(db().delete(documentPrint).where(eq(documentPrint.id, pr.id)))).toContain("are kept");
    // who printed: a member of staff, a family, or neither (the system's mail), never both (s4_prints)
    const [f] = await db().execute<{ id: string }>(sql`insert into family default values returning id`);
    madeFamily = f!.id;
    const by = (who: { printedBy?: string; familyId?: string }) =>
      broken(
        db()
          .insert(documentPrint)
          .values({ documentId: doc.id, via: "email", ...who }),
      );
    expect(await by({ printedBy: ADMIN, familyId: f!.id })).toBe("document_print_by_one");
    expect(await by({ familyId: crypto.randomUUID() })).toBe("document_print_family_id_family_id_fk");
    expect(await by({ familyId: f!.id })).toBe("");
    expect(await by({})).toBe("");
  });

  it("the Data API roles hold nothing on the three tables", async () => {
    const r = await db().execute<{ n: number }>(sql`select count(*)::int n from information_schema.role_table_grants
      where grantee in ('anon', 'authenticated') and table_name in ('payment', 'term_entry', 'document_print')`);
    expect(r[0].n).toBe(0);
  });
});
