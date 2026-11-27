// The Payments log (F6, plan M12 decision 15): payments in the user's institutions, newest first, totals by mode.
import { and, desc, eq, gte, inArray, lte, sql, type SQL } from "drizzle-orm";
import { can, institutionsFor, type AuthUser } from "@/lib/authz";
import { db } from "./client";
import { division, enrolment, grade, payment, student, termEntry, userProfile } from "./schema";

export type PaymentMode = (typeof payment.$inferSelect)["mode"];
export const PAYMENT_MODES: readonly PaymentMode[] = ["cash", "pos", "nomod", "account_transfer", "other"];
export const MODE_LABEL: Record<PaymentMode, string> = {
  cash: "Cash",
  pos: "POS",
  nomod: "Nomod",
  account_transfer: "Account transfer",
  other: "Other",
};

/** `from` and `to` are ISO dates (received_on, both included); the caller defaults both to today. */
export type PaymentsFilters = { from: string; to: string; mode?: PaymentMode; takenBy?: string };

/** "Term 2" or "Terms 2, 3" */
export const termsLabel = (terms: number[]) => `Term${terms.length > 1 ? "s" : ""} ${terms.join(", ")}`;

/**
 * Three queries however many payments: the payments with their pupil and taker, their term entries (which terms each went
 * to), and the takers for the picker. A cancelled payment counts nowhere and is not listed (M14 shows it struck through).
 */
export async function paymentsLog(user: AuthUser, f: PaymentsFilters) {
  if (!user.isActive || !can[user.role].has("payment.log"))
    throw new Error("The payments log is not open to this user");
  const ids = institutionsFor(user);
  const scope: SQL | undefined =
    ids === null ? undefined : ids.length ? inArray(payment.institutionId, [...ids]) : sql`false`;
  const live = sql`${payment.cancelledAt} is null`;
  const where = and(
    scope,
    live,
    gte(payment.receivedOn, f.from),
    lte(payment.receivedOn, f.to),
    f.mode ? eq(payment.mode, f.mode) : undefined,
    f.takenBy ? eq(payment.createdBy, f.takenBy) : undefined,
  );
  const [rows, takers] = await Promise.all([
    db()
      .select({
        id: payment.id,
        receivedOn: payment.receivedOn,
        receiptNo: payment.receiptNo,
        studentName: student.fullName,
        admissionNo: student.admissionNo,
        gradeName: grade.name,
        divisionName: division.name,
        mode: payment.mode,
        reference: payment.reference,
        amount: payment.amount,
        takenBy: userProfile.fullName,
        beforeVatFils: payment.beforeVatFils,
        vatFils: payment.vatFils,
      })
      .from(payment)
      .innerJoin(enrolment, eq(enrolment.id, payment.enrolmentId))
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .innerJoin(grade, eq(grade.id, enrolment.gradeId))
      .leftJoin(division, eq(division.id, enrolment.divisionId))
      .innerJoin(userProfile, eq(userProfile.userId, payment.createdBy))
      .where(where)
      .orderBy(desc(payment.receivedOn), desc(payment.createdAt), desc(payment.receiptNo)),
    db()
      .selectDistinct({ id: userProfile.userId, name: userProfile.fullName })
      .from(payment)
      .innerJoin(userProfile, eq(userProfile.userId, payment.createdBy))
      .where(and(scope, live))
      .orderBy(userProfile.fullName),
  ]);
  const termsOf = new Map<string, number[]>();
  if (rows.length) {
    const entries = await db()
      .select({ paymentId: termEntry.paymentId, term: termEntry.term })
      .from(termEntry)
      .where(
        and(
          inArray(
            termEntry.paymentId,
            rows.map((r) => r.id),
          ),
          eq(termEntry.kind, "payment"),
        ),
      )
      .orderBy(termEntry.term);
    for (const e of entries) termsOf.set(e.paymentId!, [...(termsOf.get(e.paymentId!) ?? []), e.term]);
  }
  const totals = {
    total: 0,
    byMode: Object.fromEntries(PAYMENT_MODES.map((m) => [m, 0])) as Record<PaymentMode, number>,
  };
  for (const r of rows) {
    totals.total += r.amount;
    totals.byMode[r.mode] += r.amount;
  }
  return {
    rows: rows.map((r) => ({
      ...r,
      grade: r.divisionName ? `${r.gradeName} · ${r.divisionName}` : r.gradeName,
      terms: termsOf.get(r.id) ?? [],
    })),
    totals,
    takers,
  };
}
