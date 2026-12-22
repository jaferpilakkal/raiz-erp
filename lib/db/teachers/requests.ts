// Parents' leave requests (T8). Who sees one is worked out from the child's class today (decision 7), so a new class
// teacher, or a child's new class, gets the waiting ones with no row moved.
import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { institutionsForAny, type AuthUser } from "@/lib/authz";
import { db } from "@/lib/db/client";
import { holidaysOf } from "@/lib/db/hr/leave";
import { enrolment, leaveRequest, student } from "@/lib/db/schema";
import { leaveDays } from "@/lib/hr/days";
import { heldClasses } from "./classes";

const its = eq(enrolment.id, leaveRequest.enrolmentId);
/** A request still to answer: of a child in Raiz and in a class. Read with its enrolment joined. */
export const waiting = and(
  isNull(leaveRequest.outcome),
  eq(enrolment.status, "enrolled"),
  isNotNull(enrolment.divisionId),
);

/** How many wait for an answer in one class (T6). */
export async function waitingIn(divisionId: string) {
  const [r] = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(leaveRequest)
    .innerJoin(enrolment, its)
    .where(and(waiting, eq(enrolment.divisionId, divisionId)));
  return r!.n;
}

/**
 * How many wait for this login today: the menu's number, asked on every request. A login that answers none costs no
 * query, one with nothing waiting at its institutions one; only then is it worked out whose class each is in.
 */
export async function pendingLeaveRequests(user: AuthUser, day: string): Promise<number> {
  const at = institutionsForAny(user, ["class.teach", "class.cover"]);
  if (!user.isActive || at?.length === 0) return 0;
  const rows = await db()
    .select({ divisionId: enrolment.divisionId, n: sql<number>`count(*)::int` })
    .from(leaveRequest)
    .innerJoin(enrolment, its)
    .where(and(waiting, at ? inArray(leaveRequest.institutionId, at) : undefined))
    .groupBy(enrolment.divisionId);
  if (!rows.length) return 0;
  const held = new Set((await heldClasses(user, day)).map((c) => c.id));
  return rows.reduce((sum, r) => sum + (held.has(r.divisionId!) ? r.n : 0), 0);
}

/** The requests of the classes the login has today: to answer, the longest waiting first; answered, the newest first. */
export async function leaveRequests(user: AuthUser, day: string) {
  const classes = await heldClasses(user, day);
  if (!classes.length) return { classes, waiting: [], answered: [] };
  const rows = await db()
    .select({
      id: leaveRequest.id,
      enrolmentId: leaveRequest.enrolmentId,
      divisionId: enrolment.divisionId,
      institutionId: leaveRequest.institutionId,
      name: student.fullName,
      from: leaveRequest.fromDate,
      to: leaveRequest.toDate,
      half: leaveRequest.halfDay,
      reason: leaveRequest.reason,
      fileName: leaveRequest.fileName,
      outcome: leaveRequest.outcome,
      answerReason: leaveRequest.answerReason,
      answeredAt: leaveRequest.answeredAt,
    })
    .from(leaveRequest)
    .innerJoin(enrolment, its)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .where(
      and(
        inArray(
          enrolment.divisionId,
          classes.map((c) => c.id),
        ),
        or(waiting, isNotNull(leaveRequest.outcome)),
      ),
    )
    .orderBy(desc(leaveRequest.answeredAt), asc(leaveRequest.askedAt), asc(leaveRequest.id));
  const holidays = new Map(
    await Promise.all(
      [...new Set(rows.map((r) => r.institutionId))].map(async (i) => [i, await holidaysOf(i)] as const),
    ),
  );
  const all = rows.map((r) => ({
    ...r,
    days: leaveDays(r, holidays.get(r.institutionId)!),
    label: classes.find((c) => c.id === r.divisionId)!.label,
  }));
  return { classes, waiting: all.filter((r) => !r.outcome), answered: all.filter((r) => r.outcome) };
}
export type LeaveRequestRow = Awaited<ReturnType<typeof leaveRequests>>["waiting"][number];

/** A request's file and the class the child is in now; null for an unknown one. */
export async function requestFile(id: string) {
  const [r] = await db()
    .select({ path: leaveRequest.path, divisionId: enrolment.divisionId })
    .from(leaveRequest)
    .innerJoin(enrolment, its)
    .where(eq(leaveRequest.id, id));
  return r ?? null;
}
