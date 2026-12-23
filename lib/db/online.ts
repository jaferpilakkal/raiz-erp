// Reads of paying online (stage 4 PR 6): the years a payment is asked for, a link, and what waits to be matched.
import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { institutionsFor, may, type AuthUser } from "@/lib/authz";
import { firstName } from "@/lib/families/labels";
import { nomodOf } from "@/lib/nomod";
import { db, type Db, type Tx } from "./client";
import { collectionScope, feeRows, leftBalances } from "./collection";
import { isLive, isOpen } from "./family/children";
import {
  academicYear,
  document,
  enrolment,
  grade,
  guardian,
  institution,
  onlinePayment,
  onlinePaymentPart,
  payLink,
  payment,
  student,
} from "./schema";

export const isUuid = (value: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

/** The institution's name and its Nomod account (null: it takes no payment online). */
export async function accountOf(institutionId: string, q: Db | Tx = db()) {
  const [i] = await q
    .select({ name: institution.name, shortCode: institution.shortCode, tone: institution.tone })
    .from(institution)
    .where(eq(institution.id, institutionId));
  return i ? { ...i, nomod: nomodOf(i.shortCode) } : null;
}

/** Of these institutions, those that take payments online. */
export async function paysOnline(institutionIds: string[]): Promise<Set<string>> {
  if (!institutionIds.length) return new Set();
  const rows = await db()
    .select({ id: institution.id, shortCode: institution.shortCode })
    .from(institution)
    .where(inArray(institution.id, institutionIds));
  return new Set(rows.filter((r) => nomodOf(r.shortCode)).map((r) => r.id));
}

/**
 * These years as `familyOwed` reads them, and what names them on a payment page: the earliest year first, then by id,
 * the order everybody locks several years in.
 */
export async function payYears(enrolmentIds: string[], day: string, q: Db | Tx = db()) {
  if (!enrolmentIds.length) return [];
  const rows = await q
    .select({
      enrolmentId: enrolment.id,
      studentName: student.fullName,
      institutionId: enrolment.institutionId,
      academicYearId: enrolment.academicYearId,
      yearLabel: academicYear.label,
      gradeName: grade.name,
      status: enrolment.status,
      statusDate: enrolment.statusEffectiveDate,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .where(inArray(enrolment.id, enrolmentIds))
    .orderBy(asc(academicYear.startDate), asc(enrolment.id));
  const balances = await leftBalances(
    rows.filter((r) => !isOpen(r)).map((r) => r.enrolmentId),
    q,
  );
  return rows.map(({ statusDate, ...r }) => ({
    ...r,
    live: isLive({ status: r.status, endedOn: isOpen(r) ? null : statusDate }, day),
    balance: balances.get(r.enrolmentId) ?? 0,
  }));
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** The payment link a token opens; null for one that was never made. `old`: it is past its 30 days. */
export async function linkOf(token: string, now = new Date()) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [l] = await db()
    .select()
    .from(payLink)
    .where(eq(payLink.tokenHash, hashToken(token)));
  return l ? { ...l, old: l.until <= now } : null;
}
export type PayLink = NonNullable<Awaited<ReturnType<typeof linkOf>>>;

/** A link that still works, for its page and its button: null for an old or unknown one, and where Nomod is off. */
export async function openLink(token: string, now = new Date()) {
  const l = await linkOf(token, now);
  return l && !l.old && (await accountOf(l.institutionId))?.nomod ? l : null;
}

/** The online payment and what was asked for it, with each child's name; null for an unknown id. */
export async function onlineOf(id: string) {
  if (!isUuid(id)) return null;
  const [p] = await db().select().from(onlinePayment).where(eq(onlinePayment.id, id));
  if (!p) return null;
  const parts = await db()
    .select({ enrolmentId: onlinePaymentPart.enrolmentId, amount: onlinePaymentPart.amount })
    .from(onlinePaymentPart)
    .where(eq(onlinePaymentPart.onlinePaymentId, id));
  return { ...p, parts };
}

/** The receipts an online payment made, one for each child. A cancelled one is no receipt to hand out. */
export async function onlineReceipts(id: string) {
  const rows = await db()
    .select({
      documentId: document.id,
      receiptNo: payment.receiptNo,
      amount: payment.amount,
      enrolmentId: payment.enrolmentId,
      studentName: student.fullName,
      cancelledAt: payment.cancelledAt,
    })
    .from(payment)
    .innerJoin(document, and(eq(document.paymentId, payment.id), eq(document.kind, "receipt")))
    .innerJoin(enrolment, eq(enrolment.id, payment.enrolmentId))
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .where(eq(payment.onlinePaymentId, id))
    .orderBy(asc(student.fullName), asc(payment.receiptNo));
  return rows.map((r) => ({ ...r, name: firstName(r.studentName) }));
}

/** Who sees what waits: who may give it to a student (`fee.collect`), or mark it paid back (`fee.refund`). */
export const mayDecide = (user: AuthUser) => may(user, "fee.collect") || may(user, "fee.refund");

/** The institutions where this user sees and decides payments to match. */
const matchScope = (user: AuthUser) => {
  const [collect, refund] = [institutionsFor(user, "fee.collect"), institutionsFor(user, "fee.refund")];
  if (collect === null || refund === null) return sql`true`;
  const ids = [...new Set([...collect, ...refund])];
  return ids.length ? inArray(onlinePayment.institutionId, ids) : sql`false`;
};

/** How many wait to be matched: the menu's number and the tab's. 0 without a query for who may not decide. */
export async function countToMatch(user: AuthUser): Promise<number> {
  if (!mayDecide(user)) return 0;
  return db().$count(onlinePayment, and(eq(onlinePayment.status, "to_match"), matchScope(user)));
}

/**
 * P12: what waits, the newest first. "What Nomod says" is the first contact and what was asked where Raiz asked, else
 * nothing is known of who paid (no payer's detail is kept).
 */
export async function paymentsToMatch(user: AuthUser) {
  if (!mayDecide(user)) return [];
  const rows = await db()
    .select({
      id: onlinePayment.id,
      institutionId: onlinePayment.institutionId,
      institutionName: institution.name,
      familyId: onlinePayment.familyId,
      what: onlinePayment.what,
      why: onlinePayment.why,
      currency: onlinePayment.currency,
      amountFils: onlinePayment.amountFils,
      paidFils: onlinePayment.paidFils,
      paidAt: onlinePayment.paidAt,
      chargeId: onlinePayment.chargeId,
    })
    .from(onlinePayment)
    .innerJoin(institution, eq(institution.id, onlinePayment.institutionId))
    .where(and(eq(onlinePayment.status, "to_match"), matchScope(user)))
    .orderBy(desc(onlinePayment.paidAt), desc(onlinePayment.createdAt));
  if (!rows.length) return [];
  const parts = await db()
    .select({
      id: onlinePaymentPart.onlinePaymentId,
      name: student.fullName,
      amount: onlinePaymentPart.amount,
      gradeName: grade.name,
    })
    .from(onlinePaymentPart)
    .innerJoin(enrolment, eq(enrolment.id, onlinePaymentPart.enrolmentId))
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .where(
      inArray(
        onlinePaymentPart.onlinePaymentId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(asc(student.fullName));
  const familyIds = rows.flatMap((r) => r.familyId ?? []);
  const parents = familyIds.length
    ? await db()
        .select({ familyId: guardian.familyId, relation: guardian.relation, fullName: guardian.fullName })
        .from(guardian)
        .where(inArray(guardian.familyId, familyIds))
        .orderBy(asc(guardian.relation))
    : [];
  return rows.map((r) => {
    const of = parents.filter((g) => g.familyId === r.familyId);
    const contact = (of.find((g) => g.relation === "father") ?? of[0])?.fullName;
    const own = parts.filter((x) => x.id === r.id);
    const children = [...new Set(own.map((x) => x.name))];
    // "For the children it was paid for": more than one part, and what was paid is what was asked, in dirhams
    const asked =
      own.length > 1 && r.currency === "AED" && r.paidFils === r.amountFils
        ? own.map(({ name, amount, gradeName }) => ({ name, amount, gradeName }))
        : null;
    const who = contact ?? (children.join(", ") || null);
    return { ...r, paidFils: r.paidFils!, paidAt: r.paidAt!, who, children, asked };
  });
}
export type ToMatch = Awaited<ReturnType<typeof paymentsToMatch>>[number];

/**
 * "For a student": everybody at the institution who owes something, in any year, with what they owe. The caller has
 * checked `fee.collect` there.
 */
export async function studentsOwing(user: AuthUser, institutionId: string, day: string) {
  const scope = collectionScope(user);
  if (!scope) return [];
  const rows = await feeRows([scope, eq(enrolment.institutionId, institutionId)], day);
  return rows.flatMap((r) => {
    const owes = r.terms.reduce((sum, t) => sum + t.total - t.paid, 0);
    return owes > 0
      ? [{ enrolmentId: r.id, name: r.studentName, admissionNo: r.admissionNo, grade: r.gradeName, owes }]
      : [];
  });
}

/** An institution's payments still to decide, for the bell. */
export async function matchWaiting(institutionId: string) {
  return db()
    .select({
      id: onlinePayment.id,
      paidFils: onlinePayment.paidFils,
      currency: onlinePayment.currency,
      paidAt: onlinePayment.paidAt,
    })
    .from(onlinePayment)
    .where(and(eq(onlinePayment.institutionId, institutionId), eq(onlinePayment.status, "to_match")));
}
