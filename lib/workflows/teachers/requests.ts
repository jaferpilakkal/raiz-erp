// Parents' leave requests (T8; stage 2, decision 7): the only writer of `leave_request`. Everything here locks the
// child's enrolment first and the request after it, the order `changeStatus` takes them in.
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { nextDay } from "@/lib/books/dates";
import { today } from "@/lib/db/applications";
import { db, type Tx } from "@/lib/db/client";
import { holidaysOf } from "@/lib/db/hr/leave";
import { academicYear, enrolment, leaveRequest, studentAbsence } from "@/lib/db/schema";
import { classAccess } from "@/lib/db/teachers/classes";
import { isWorkingDay, leaveDays } from "@/lib/hr/days";
import type { AnswerRequestInput, AskLeaveInput } from "@/lib/validators/teachers";
import { done, fail, run, type BooksResult } from "@/lib/workflows/books/run";
import { saving, store, type RemarkFile } from "./files";

const NOT_THERE = fail("not_found", "This request is not available to you.");
const ENDED = fail("ended", "This request has already been answered.");

async function lockChild(tx: Tx, enrolmentId: string) {
  const [e] = await tx
    .select({
      status: enrolment.status,
      divisionId: enrolment.divisionId,
      institutionId: enrolment.institutionId,
      academicYearId: enrolment.academicYearId,
    })
    .from(enrolment)
    .where(eq(enrolment.id, enrolmentId))
    .for("no key update");
  return e;
}

// No screen calls these two yet, and they check no right: the parent's action of stage 4 authorizes the child.

/** "Ask for leave" (Parents P6). Days that have passed may be asked for. */
export async function askLeave(actorId: string, input: AskLeaveInput, file: RemarkFile | null): Promise<BooksResult> {
  const { enrolmentId, from, to, half, reason } = input;
  const [at] = await db()
    .select({ institutionId: enrolment.institutionId })
    .from(enrolment)
    .where(eq(enrolment.id, enrolmentId));
  if (!at) return fail("not_found", "This student is not available to you.");
  const stored = file && (await store(at.institutionId, file));
  if (stored && !stored.ok) return stored;

  return saving({ id: actorId }, stored ? [stored] : [], async (tx) => {
    const child = await lockChild(tx, enrolmentId);
    if (child.status !== "enrolled") return fail("left", "No leave can be asked for a child who has left.");
    const [year] = await tx
      .select({ from: academicYear.startDate, to: academicYear.endDate })
      .from(academicYear)
      .where(eq(academicYear.id, child.academicYearId));
    if (from < year.from || to > year.to) return fail("outside_year", "Choose dates inside the school year.");
    const holidays = await holidaysOf(child.institutionId, { from, to }, tx);
    if (!leaveDays({ from, to, half }, holidays))
      return fail("no_school_day", "Choose dates with at least one school day.");
    await tx.insert(leaveRequest).values({
      enrolmentId,
      institutionId: child.institutionId,
      academicYearId: child.academicYearId,
      fromDate: from,
      toDate: to,
      halfDay: half,
      reason,
      path: stored?.path,
      fileName: stored?.fileName,
      askedBy: actorId,
    });
    return done;
  });
}

const ended = (actorId: string | null, outcome: "approved" | "rejected" | "closed" | "taken_back") => ({
  outcome,
  answeredBy: actorId,
  answeredAt: sql`now()`,
});

/** The parent takes a request back while it waits (Parents P6). */
export async function takeBackRequest(
  actorId: string,
  { requestId, enrolmentId }: { requestId: string; enrolmentId: string },
): Promise<BooksResult> {
  return run(actorId, "teachers", async (tx) => {
    await lockChild(tx, enrolmentId);
    const [r] = await tx
      .select({ outcome: leaveRequest.outcome })
      .from(leaveRequest)
      .where(and(eq(leaveRequest.id, requestId), eq(leaveRequest.enrolmentId, enrolmentId)))
      .for("update");
    if (!r) return NOT_THERE;
    if (r.outcome) return ENDED;
    await tx.update(leaveRequest).set(ended(actorId, "taken_back")).where(eq(leaveRequest.id, requestId));
    return done;
  });
}

/** Approve or Reject (T8), by whoever has the child's present class today: its teacher, or the coordinator who covers it. */
export async function answerRequest(actor: AuthUser, input: AnswerRequestInput): Promise<BooksResult> {
  return run(actor.id, "teachers", async (tx) => {
    const byId = eq(leaveRequest.id, input.requestId);
    const [of] = await tx.select({ enrolmentId: leaveRequest.enrolmentId }).from(leaveRequest).where(byId);
    if (!of) return NOT_THERE;
    const child = await lockChild(tx, of.enrolmentId);
    if (!child.divisionId || !(await classAccess(actor, child.divisionId, today(), tx))) return NOT_THERE;
    const [r] = await tx.select().from(leaveRequest).where(byId).for("update");
    if (r.outcome) return ENDED;
    if (input.answer === "reject") {
      await tx
        .update(leaveRequest)
        .set({ ...ended(actor.id, "rejected"), answerReason: input.reason })
        .where(byId);
      return done;
    }
    await tx.update(leaveRequest).set(ended(actor.id, "approved")).where(byId);
    // holidays too: whether a day counts is decided when it is read (ADR-055)
    const days: string[] = [];
    for (let day = r.fromDate; day <= r.toDate; day = nextDay(day)) if (isWorkingDay(day, [])) days.push(day);
    await tx
      .insert(studentAbsence)
      .values(
        days.map((day) => ({
          enrolmentId: r.enrolmentId,
          institutionId: r.institutionId,
          academicYearId: r.academicYearId,
          day,
          halfDay: r.halfDay,
          reason: r.reason,
          requestId: r.id,
          recordedBy: actor.id,
        })),
      )
      // an absence already recorded becomes an approved one, unless another request has it; leave for half the day does
      // not cover a whole day away
      .onConflictDoUpdate({
        target: [studentAbsence.enrolmentId, studentAbsence.day],
        targetWhere: isNull(studentAbsence.removedAt),
        set: { requestId: r.id, reason: sql`coalesce(${studentAbsence.reason}, excluded.reason)` },
        setWhere: and(isNull(studentAbsence.requestId), r.halfDay ? eq(studentAbsence.halfDay, true) : undefined),
      });
    return done;
  });
}

/**
 * A child who leaves has nothing left to answer (gap 17): for the save that takes them out, which holds the enrolments.
 * No actor: the night their year ends.
 */
export async function closeRequestsOf(tx: Tx, actorId: string | null, enrolmentIds: string[]) {
  await tx
    .update(leaveRequest)
    .set(ended(actorId, "closed"))
    .where(and(inArray(leaveRequest.enrolmentId, enrolmentIds), isNull(leaveRequest.outcome)));
}
