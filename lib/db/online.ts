// Reads of paying online (stage 4 PR 6): the years a payment is asked for, a link, and what waits to be matched.
import { createHash } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { institutionsFor, may, type AuthUser } from "@/lib/authz";
import { allocate } from "@/lib/fees/terms";
import { andList, firstName } from "@/lib/families/labels";
import { nomodOf } from "@/lib/nomod";
import { today } from "./applications";
import { db, type Db, type Tx } from "./client";
import { collectionScope, feeRows, leftBalances } from "./collection";
import { isLive, isOpen } from "./family/children";
import { familyOwed } from "./family/fees";
import {
  academicYear,
  document,
  enrolment,
  feeChangeNote,
  grade,
  guardian,
  institution,
  onlinePayment,
  onlinePaymentPart,
  payLink,
  payment,
  student,
  termEntry,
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
      yearEnds: academicYear.endDate,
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

/** What "Payment link" offers on a fee account (P12); null where paying online is not open or nothing is to pay. */
export async function payLinkFor(institutionId: string, enrolmentId: string, day = today()) {
  if (!(await paysOnline([institutionId])).size) return null;
  const { toMonth, pending } = (await familyOwed(await payYears([enrolmentId], day), day)).get(enrolmentId)!;
  return toMonth > 0 || pending > 0 ? { month: toMonth, all: pending } : null;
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

/** The institutions where this user sees and decides payments to match; null: every one. */
const matchIds = (user: AuthUser) => {
  const [collect, refund] = [institutionsFor(user, "fee.collect"), institutionsFor(user, "fee.refund")];
  return collect === null || refund === null ? null : [...new Set([...collect, ...refund])];
};

const matchScope = (user: AuthUser) => {
  const ids = matchIds(user);
  if (ids === null) return sql`true`;
  return ids.length ? inArray(onlinePayment.institutionId, ids) : sql`false`;
};

/** Whether this user's waiting payments can be of more than one institution: then each row names its own (P12). */
export const matchesSeveral = (user: AuthUser) => matchIds(user)?.length !== 1;

/** How many wait to be matched: the menu's number and the tab's. 0 without a query for who may not decide. */
export async function countToMatch(user: AuthUser): Promise<number> {
  if (!mayDecide(user)) return 0;
  return db().$count(onlinePayment, and(eq(onlinePayment.status, "to_match"), matchScope(user)));
}

type Asked = { id: string; askedAt: Date };
type Part = { id: string; enrolmentId: string; amount: number };

/**
 * The terms each part was asked for, by "payment enrolment": the oldest owed when it was asked, as the counter places
 * money. Left out where that cannot be told: the fees of the year have changed since (every change leaves its note), or
 * the figure does not fit what the terms owed then.
 */
async function termsAsked(rows: Asked[], parts: Part[]) {
  const out = new Map<string, string>();
  const ids = [...new Set(parts.map((p) => p.enrolmentId))];
  if (!ids.length) return out;
  const [years, changes] = await Promise.all([
    feeRows([inArray(enrolment.id, ids)], today()),
    db().select().from(feeChangeNote).where(inArray(feeChangeNote.enrolmentId, ids)),
  ]);
  for (const part of parts) {
    const { askedAt } = rows.find((r) => r.id === part.id)!;
    const year = years.find((y) => y.id === part.enrolmentId);
    if (!year || changes.some((c) => c.enrolmentId === part.enrolmentId && c.createdAt > askedAt)) continue;
    const entries = await db()
      .select({ term: termEntry.term, amount: termEntry.amount })
      .from(termEntry)
      .where(and(eq(termEntry.enrolmentId, part.enrolmentId), lte(termEntry.createdAt, askedAt)));
    const owed = year.terms.map((t, i) =>
      Math.max(t.total - entries.filter((e) => e.term === i + 1).reduce((sum, e) => sum + e.amount, 0), 0),
    ) as [number, number, number];
    if (part.amount > owed[0] + owed[1] + owed[2]) continue;
    const terms = allocate(part.amount, owed).flatMap((x, i) => (x ? [String(i + 1)] : []));
    out.set(`${part.id} ${part.enrolmentId}`, `Term${terms.length > 1 ? "s" : ""} ${andList(terms)}`);
  }
  return out;
}

/** What staff took for the years of these rows since the first of them was asked for, the latest first. */
async function counterPayments(rows: Asked[], parts: Part[]) {
  const ids = parts.filter((p) => rows.some((r) => r.id === p.id)).map((p) => p.enrolmentId);
  if (!ids.length) return [];
  return db()
    .select({ enrolmentId: payment.enrolmentId, createdAt: payment.createdAt })
    .from(payment)
    .where(
      and(
        inArray(payment.enrolmentId, ids),
        isNotNull(payment.createdBy),
        eq(payment.imported, false),
        isNull(payment.cancelledAt),
        gt(payment.createdAt, new Date(Math.min(...rows.map((r) => r.askedAt.getTime())))),
      ),
    )
    .orderBy(desc(payment.createdAt));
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
      askedAt: onlinePayment.createdAt,
    })
    .from(onlinePayment)
    .innerJoin(institution, eq(institution.id, onlinePayment.institutionId))
    .where(and(eq(onlinePayment.status, "to_match"), matchScope(user)))
    .orderBy(desc(onlinePayment.paidAt), desc(onlinePayment.createdAt));
  if (!rows.length) return [];
  const parts = await db()
    .select({
      id: onlinePaymentPart.onlinePaymentId,
      enrolmentId: onlinePaymentPart.enrolmentId,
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
  const terms = await termsAsked(rows, parts);
  const counter = await counterPayments(
    rows.filter((r) => r.why === "above_pending"),
    parts,
  );
  return rows.map((r) => {
    const of = parents.filter((g) => g.familyId === r.familyId);
    const contact = (of.find((g) => g.relation === "father") ?? of[0])?.fullName;
    const own = parts.filter((x) => x.id === r.id);
    // each child with the terms asked for, where they can be told (P12 "Meera Thomas, Term 2")
    const children = own.map((x) => [x.name, terms.get(`${r.id} ${x.enrolmentId}`)].filter(Boolean).join(", "));
    // "For the children it was paid for": more than one part, and what was paid is what was asked, in dirhams
    const asked =
      own.length > 1 && r.currency === "AED" && r.paidFils === r.amountFils
        ? own.map(({ name, amount, gradeName }) => ({ name, amount, gradeName }))
        : null;
    const counterAt = counter.find((c) => c.createdAt > r.askedAt && own.some((x) => x.enrolmentId === c.enrolmentId));
    return {
      ...r,
      paidFils: r.paidFils!,
      paidAt: r.paidAt!,
      who: contact ?? null,
      children,
      asked,
      /** When a member of staff took money for one of these years after it was asked for; the latest. */
      counterAt: counterAt?.createdAt ?? null,
    };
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
