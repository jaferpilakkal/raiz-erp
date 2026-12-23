// The Payments log (F6, plan M12 decision 15): payments in the user's institutions, newest first, totals by mode.
import { and, eq, gte, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";
import { institutionsFor, may, type AuthUser } from "@/lib/authz";
import { alias, type PgColumn } from "drizzle-orm/pg-core";
import { ONLINE_TAKER } from "@/lib/documents/receipt";
import { db } from "./client";
import { logTotals } from "./payments-totals";
import { division, enrolment, grade, payment, refund, student, termEntry, userProfile } from "./schema";

export type PaymentMode = (typeof payment.$inferSelect)["mode"];
export const PAYMENT_MODES: readonly PaymentMode[] = ["cash", "pos", "nomod", "account_transfer", "cheque", "other"];
// the labels are the receipt's own (`MODE`), so the receipt, F2, F6 and the CSV name a mode alike
export { MODE as MODE_LABEL } from "@/lib/documents/receipt";

/** `from` and `to` are ISO dates (received_on, both included); the caller defaults both to today. */
/** `institutionId` narrows within the user's own institutions: the dashboard's scope tab sets it, F6 has no such filter. */
export type PaymentsFilters = {
  from: string;
  to: string;
  mode?: PaymentMode;
  takenBy?: string;
  institutionId?: string;
};

/** "Term 2" or "Terms 2, 3" */
export const termsLabel = (terms: number[]) => `Term${terms.length > 1 ? "s" : ""} ${terms.join(", ")}`;

/** What a row of the log is: a receipt (struck through when cancelled), a refund, or the cancellation of a receipt. */
export type LogKind = "payment" | "refund" | "cancellation";
export type LogRow = {
  key: string;
  kind: LogKind;
  /** A cancelled receipt: listed struck through, counted nowhere. */
  cancelled: boolean;
  /** received_on, refunded_on or the day of the cancellation (UAE) */
  date: string;
  /** the receipt's or credit note's number */
  no: string;
  /** the enrolment, so the student's name links to their fees (F2) */
  enrolmentId: string;
  studentName: string;
  admissionNo: string;
  grade: string;
  terms: number[];
  mode: PaymentMode;
  reference: string | null;
  /** a refund is negative; a cancellation and a cancelled receipt carry none (they count nowhere) */
  amount: number | null;
  beforeVatFils: number | null;
  vatFils: number | null;
  takenBy: string;
  /** a cancellation: "Cancelled", the receipt's number and the reason; a cancelled receipt: its credit note */
  note: string | null;
};

/**
 * Five queries however many rows (M14 decision 9): receipts received in the range (cancelled ones too), receipts cancelled
 * in it, refunds, the terms each receipt went to, and the takers for the picker. Money in is the live receipts; a refund
 * is listed apart; a cancelled receipt counts nowhere; carries are not listed. The method totals are money in only; `net` is
 * what came in less the refunds.
 */
export async function paymentsLog(user: AuthUser, f: PaymentsFilters) {
  if (!may(user, "payment.log")) throw new Error("The payments log is not open to this user");
  const ids = institutionsFor(user, "payment.log");
  const inScope = (col: PgColumn): SQL | undefined =>
    ids === null ? undefined : ids.length ? inArray(col, [...ids]) : sql`false`;
  const instSql: SQL =
    ids === null
      ? sql`true`
      : ids.length
        ? sql`institution_id in (${sql.join(
            ids.map((i) => sql`${i}::uuid`),
            sql`, `,
          )})`
        : sql`false`;
  const cancelledOn = sql<string>`(${payment.cancelledAt} at time zone 'Asia/Dubai')::date::text`;
  const cols = {
    id: payment.id,
    receivedOn: payment.receivedOn,
    createdAt: payment.createdAt,
    receiptNo: payment.receiptNo,
    cancelledAt: payment.cancelledAt,
    cancelledDay: cancelledOn,
    creditNoteNo: payment.creditNoteNo,
    imported: payment.imported,
    cancelReason: payment.cancelReason,
    enrolmentId: payment.enrolmentId,
    studentName: student.fullName,
    admissionNo: student.admissionNo,
    gradeName: grade.name,
    divisionName: division.name,
    mode: payment.mode,
    reference: payment.reference,
    amount: payment.amount,
    beforeVatFils: payment.beforeVatFils,
    vatFils: payment.vatFils,
    takenBy: sql<string>`coalesce(${userProfile.fullName}, ${ONLINE_TAKER})`,
  };
  // "Taken by" is a member of staff, or the online payments (`link`), which have none and no refunds
  const tookIt = (col: PgColumn) => (!f.takenBy ? undefined : f.takenBy === "link" ? isNull(col) : eq(col, f.takenBy));
  const staffDid = (col: PgColumn) => (!f.takenBy ? undefined : f.takenBy === "link" ? sql`false` : eq(col, f.takenBy));
  const canceller = alias(userProfile, "canceller");
  const paymentRows = () =>
    db()
      .select({ ...cols, cancelledBy: canceller.fullName })
      .from(payment)
      .innerJoin(enrolment, eq(enrolment.id, payment.enrolmentId))
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .innerJoin(grade, eq(grade.id, enrolment.gradeId))
      .leftJoin(division, eq(division.id, enrolment.divisionId))
      .leftJoin(userProfile, eq(userProfile.userId, payment.createdBy))
      .leftJoin(canceller, eq(canceller.userId, payment.cancelledBy));
  const [received, cancelledRows, refunds, takers] = await Promise.all([
    paymentRows().where(
      and(
        inScope(payment.institutionId),
        f.institutionId ? eq(payment.institutionId, f.institutionId) : undefined,
        gte(payment.receivedOn, f.from),
        lte(payment.receivedOn, f.to),
        f.mode ? eq(payment.mode, f.mode) : undefined,
        tookIt(payment.createdBy),
      ),
    ),
    paymentRows().where(
      and(
        inScope(payment.institutionId),
        f.institutionId ? eq(payment.institutionId, f.institutionId) : undefined,
        sql`${payment.cancelledAt} is not null`,
        sql`${cancelledOn} between ${f.from} and ${f.to}`,
        f.mode ? eq(payment.mode, f.mode) : undefined,
        staffDid(payment.cancelledBy),
      ),
    ),
    db()
      .select({
        id: refund.id,
        date: refund.refundedOn,
        createdAt: refund.createdAt,
        no: refund.creditNoteNo,
        term: refund.term,
        mode: refund.mode,
        reference: refund.reference,
        amount: refund.amount,
        beforeVatFils: refund.beforeVatFils,
        vatFils: refund.vatFils,
        enrolmentId: refund.enrolmentId,
        studentName: student.fullName,
        admissionNo: student.admissionNo,
        gradeName: grade.name,
        divisionName: division.name,
        takenBy: userProfile.fullName,
      })
      .from(refund)
      .innerJoin(enrolment, eq(enrolment.id, refund.enrolmentId))
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .innerJoin(grade, eq(grade.id, enrolment.gradeId))
      .leftJoin(division, eq(division.id, enrolment.divisionId))
      .innerJoin(userProfile, eq(userProfile.userId, refund.createdBy))
      .where(
        and(
          inScope(refund.institutionId),
          f.institutionId ? eq(refund.institutionId, f.institutionId) : undefined,
          gte(refund.refundedOn, f.from),
          lte(refund.refundedOn, f.to),
          f.mode ? eq(refund.mode, f.mode) : undefined,
          staffDid(refund.createdBy),
        ),
      ),
    // the members of staff who took, cancelled or refunded, and "Payment link" last when anything was paid online
    db().execute<{ id: string; name: string }>(sql`
      select user_id::text as id, full_name as name, 0 as last from user_profile where user_id in (
        select created_by from payment where ${instSql}
        union select cancelled_by from payment where cancelled_by is not null and ${instSql}
        union select created_by from refund where ${instSql})
      union all select 'link', ${ONLINE_TAKER}, 1 where exists (
        select 1 from payment where online_payment_id is not null and ${instSql})
      order by last, name`),
  ]);

  const paymentIds = [...new Set([...received, ...cancelledRows].map((r) => r.id))];
  const termsOf = new Map<string, number[]>();
  if (paymentIds.length) {
    const entries = await db()
      .select({ paymentId: termEntry.paymentId, term: termEntry.term })
      .from(termEntry)
      .where(and(inArray(termEntry.paymentId, paymentIds), eq(termEntry.kind, "payment")))
      .orderBy(termEntry.term);
    for (const e of entries) termsOf.set(e.paymentId!, [...(termsOf.get(e.paymentId!) ?? []), e.term]);
  }
  const gradeOf = (r: { gradeName: string; divisionName: string | null }) =>
    r.divisionName ? `${r.gradeName} · ${r.divisionName}` : r.gradeName;

  const list: (LogRow & { at: number })[] = [
    ...received.map((r) => ({
      key: `p-${r.id}`,
      kind: "payment" as const,
      cancelled: r.cancelledAt !== null,
      date: r.receivedOn,
      no: r.receiptNo,
      enrolmentId: r.enrolmentId,
      studentName: r.studentName,
      admissionNo: r.admissionNo,
      grade: gradeOf(r),
      terms: termsOf.get(r.id) ?? [],
      mode: r.mode,
      reference: r.reference,
      amount: r.cancelledAt ? null : r.amount,
      beforeVatFils: r.cancelledAt ? null : r.beforeVatFils,
      vatFils: r.cancelledAt ? null : r.vatFils,
      takenBy: r.takenBy,
      note: r.cancelledAt ? `Cancelled · ${r.creditNoteNo ?? "no credit note"}` : null,
      at: +r.createdAt,
    })),
    ...cancelledRows.map((r) => ({
      key: `c-${r.id}`,
      kind: "cancellation" as const,
      cancelled: false,
      date: r.cancelledDay,
      no: r.creditNoteNo ?? r.receiptNo, // a carried-over payment cancelled has no credit note (M16 Q7)
      enrolmentId: r.enrolmentId,
      studentName: r.studentName,
      admissionNo: r.admissionNo,
      grade: gradeOf(r),
      terms: termsOf.get(r.id) ?? [],
      mode: r.mode,
      reference: r.reference,
      amount: null,
      beforeVatFils: null,
      vatFils: null,
      takenBy: r.cancelledBy ?? "",
      note: r.imported
        ? `Cancelled · carried over from the sheet · ${r.cancelReason}`
        : `Cancelled · ${r.receiptNo} · ${r.cancelReason}`,
      at: +r.cancelledAt!,
    })),
    ...refunds.map((r) => ({
      key: `r-${r.id}`,
      kind: "refund" as const,
      cancelled: false,
      date: r.date,
      no: r.no,
      enrolmentId: r.enrolmentId,
      studentName: r.studentName,
      admissionNo: r.admissionNo,
      grade: gradeOf(r),
      terms: [r.term],
      mode: r.mode,
      reference: r.reference,
      amount: -r.amount,
      beforeVatFils: -r.beforeVatFils,
      vatFils: -r.vatFils,
      takenBy: r.takenBy,
      note: null,
      at: +r.createdAt,
    })),
  ].sort((a, b) => (a.date === b.date ? b.at - a.at || b.no.localeCompare(a.no) : a.date < b.date ? 1 : -1));

  const totals = logTotals(list, PAYMENT_MODES);
  // `at` only ordered the rows
  return {
    rows: list.map(({ at, ...r }): LogRow => (void at, r)),
    totals,
    takers: [...takers].map(({ id, name }) => ({ id, name })),
  };
}
