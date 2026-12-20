// Refund requests (the owner, 8 Dec 2026; data-model §12): what F2 and the Refund requests page read.
import { and, desc, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { institutionsFor, may, type AuthUser } from "@/lib/authz";
import { db } from "./client";
import { leftBalance } from "./collection";
import { enrolment, grade, institution, refund, refundRequest, student, userProfile } from "./schema";

/** Where a request sits, for the actions' `authorize`. */
export async function refundRequestScope(id: string) {
  const [r] = await db()
    .select({ enrolmentId: refundRequest.enrolmentId, institutionId: refundRequest.institutionId })
    .from(refundRequest)
    .where(eq(refundRequest.id, id));
  return r ?? null;
}

/** The requests a user may decide: those of the institutions where they hold `fee.refund`. Null: none at all. */
function approverScope(user: AuthUser) {
  if (!may(user, "fee.refund")) return null;
  const ids = institutionsFor(user, "fee.refund");
  return ids === null ? sql`true` : ids.length ? inArray(refundRequest.institutionId, [...ids]) : sql`false`;
}

/** The sidebar's count: the pending requests the user may decide (0 for who may not refund). */
export async function pendingRefundRequests(user: AuthUser, institutionId?: string): Promise<number> {
  const scope = approverScope(user);
  if (!scope) return 0;
  const [r] = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(refundRequest)
    .where(
      and(
        scope,
        eq(refundRequest.status, "pending"),
        institutionId ? eq(refundRequest.institutionId, institutionId) : undefined,
      ),
    );
  return r?.n ?? 0;
}

/**
 * The Refund requests page: pending first, the longest waiting on top, then what was decided in the last 30 days,
 * newest first. `left`: the child of a waiting request was withdrawn, from when, and what is due back now (stage 1,
 * decision 8). Null for who may not refund anywhere.
 */
export async function refundRequests(user: AuthUser) {
  const scope = approverScope(user);
  if (!scope) return null;
  const requester = alias(userProfile, "requester");
  const decider = alias(userProfile, "decider");
  const rows = await db()
    .select({
      id: refundRequest.id,
      enrolmentId: refundRequest.enrolmentId,
      enrolmentStatus: enrolment.status,
      leftOn: enrolment.statusEffectiveDate,
      term: refundRequest.term,
      amount: refundRequest.amount,
      reason: refundRequest.reason,
      status: refundRequest.status,
      requestedAt: refundRequest.requestedAt,
      requestedBy: requester.fullName,
      decidedAt: refundRequest.decidedAt,
      decidedBy: decider.fullName,
      declineReason: refundRequest.declineReason,
      creditNoteNo: refund.creditNoteNo,
      studentName: student.fullName,
      admissionNo: student.admissionNo,
      grade: grade.name,
      institution: institution.name,
    })
    .from(refundRequest)
    .innerJoin(enrolment, eq(enrolment.id, refundRequest.enrolmentId))
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .innerJoin(institution, eq(institution.id, refundRequest.institutionId))
    .innerJoin(requester, eq(requester.userId, refundRequest.requestedBy))
    .leftJoin(decider, eq(decider.userId, refundRequest.decidedBy))
    .leftJoin(refund, eq(refund.id, refundRequest.refundId))
    .where(
      and(
        scope,
        or(eq(refundRequest.status, "pending"), gte(refundRequest.decidedAt, sql`now() - interval '30 days'`)),
      ),
    )
    .orderBy(
      sql`${refundRequest.status} <> 'pending'`,
      sql`case when ${refundRequest.status} = 'pending' then ${refundRequest.requestedAt} end`,
      desc(refundRequest.decidedAt),
    );
  return Promise.all(
    rows.map(async ({ enrolmentStatus, leftOn, ...r }) => ({
      ...r,
      left:
        r.status === "pending" && enrolmentStatus === "withdrawn"
          ? { on: leftOn, dueBack: Math.max(-(await leftBalance(r.enrolmentId)), 0) }
          : null,
    })),
  );
}
export type RefundRequestRow = NonNullable<Awaited<ReturnType<typeof refundRequests>>>[number];

/**
 * F2: each term's newest request that still says something: one waiting, or the last one declined, for the 30
 * days it stays on the requests page (an approved request shows as its refund). It shows whether or not the term is
 * still overpaid. The caller has already checked the enrolment against the user's scope.
 */
export async function termRequests(enrolmentId: string) {
  const rows = await db()
    .select({
      term: refundRequest.term,
      status: refundRequest.status,
      amount: refundRequest.amount,
      declineReason: refundRequest.declineReason,
    })
    .from(refundRequest)
    .where(
      and(
        eq(refundRequest.enrolmentId, enrolmentId),
        or(ne(refundRequest.status, "declined"), gte(refundRequest.decidedAt, sql`now() - interval '30 days'`)),
      ),
    )
    .orderBy(desc(refundRequest.requestedAt));
  const newest = new Map<number, (typeof rows)[number]>();
  for (const r of rows) if (!newest.has(r.term)) newest.set(r.term, r);
  return new Map([...newest].filter(([, r]) => r.status !== "approved"));
}
