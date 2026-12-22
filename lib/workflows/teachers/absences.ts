// Absences (T9, T7): the only writer of `student_absence` but for the approval of a leave request. The class teacher of
// the day records and removes, and on the days they cover the class the coordinator does (gaps 5, 6, 15).
import { and, asc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import type { Tx } from "@/lib/db/client";
import { holidaysOf } from "@/lib/db/hr/leave";
import { enrolment, leaveRequest, student, studentAbsence } from "@/lib/db/schema";
import { absencesOf, absencesStamp } from "@/lib/db/teachers/absences";
import { classYear } from "@/lib/db/teachers/class";
import { classAccess } from "@/lib/db/teachers/classes";
import { formatDate } from "@/lib/format";
import { dayRefusal } from "@/lib/teachers/absences";
import type { RecordAbsenceInput, RemoveAbsencesInput } from "@/lib/validators/teachers";
import { done, fail, run, type BooksResult, type Refusal } from "@/lib/workflows/books/run";
import type { EmailJob } from "@/lib/workflows/email";
import { STALE } from "./files";

const NOT_THERE = fail("not_found", "This student is not available to you.");

/**
 * Enrolled children of the class, their rows locked in one order: a move, a second save or a removal waits, and then
 * sees what this one wrote. Null when one of them is not in the class.
 */
async function inClass(tx: Tx, divisionId: string, ids: string[]) {
  const rows = await tx
    .select({ id: enrolment.id, academicYearId: enrolment.academicYearId, name: student.fullName })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .where(and(inArray(enrolment.id, ids), eq(enrolment.divisionId, divisionId), eq(enrolment.status, "enrolled")))
    .orderBy(asc(enrolment.id))
    .for("no key update", { of: enrolment });
  return rows.length === ids.length ? rows : null;
}

/** `mail`: the absences to tell the parents of (decision 12), for the action to send once it has answered. */
export async function recordAbsence(
  actor: AuthUser,
  input: RecordAbsenceInput,
): Promise<{ ok: true; mail: EmailJob[] } | Refusal> {
  const { divisionId, day } = input;
  const half = input.length === "half";
  const ids = [...new Set(input.enrolmentIds)];
  let mail: EmailJob[] = [];
  const saved = await run(
    actor.id,
    "teachers",
    async (tx) => {
      const now = today();
      const access = await classAccess(actor, divisionId, now, tx);
      if (!access) return NOT_THERE;
      const year = await classYear(divisionId, tx);
      const holidays = await holidaysOf(access.institutionId, { from: day, to: day }, tx);
      const why = dayRefusal(day, { year, holidays, today: now });
      if (why) return fail("day", why);
      const children = await inClass(tx, divisionId, ids);
      if (!children) return NOT_THERE;
      const already = await tx
        .select({ id: studentAbsence.enrolmentId })
        .from(studentAbsence)
        .where(
          and(inArray(studentAbsence.enrolmentId, ids), eq(studentAbsence.day, day), isNull(studentAbsence.removedAt)),
        );
      if (already.length) {
        const names = children.filter((c) => already.some((r) => r.id === c.id)).map((c) => c.name);
        return fail(
          "recorded",
          `${new Intl.ListFormat("en-GB").format(names.sort())} ${names.length > 1 ? "are" : "is"} already recorded as away on ${formatDate(day)}.`,
        );
      }
      // leave that covers the day: approved (its row was removed) or still waiting. Approved leave for half the day does
      // not cover a whole day away
      const leave = await tx
        .select({ id: leaveRequest.id, enrolmentId: leaveRequest.enrolmentId, outcome: leaveRequest.outcome })
        .from(leaveRequest)
        .where(
          and(
            inArray(leaveRequest.enrolmentId, ids),
            or(
              isNull(leaveRequest.outcome),
              and(eq(leaveRequest.outcome, "approved"), half ? undefined : eq(leaveRequest.halfDay, false)),
            ),
            lte(leaveRequest.fromDate, day),
            gte(leaveRequest.toDate, day),
          ),
        );
      await tx.insert(studentAbsence).values(
        children.map((c) => ({
          enrolmentId: c.id,
          institutionId: access.institutionId,
          academicYearId: c.academicYearId,
          day,
          halfDay: half,
          reason: input.reason,
          requestId: leave.find((l) => l.enrolmentId === c.id && l.outcome === "approved")?.id,
          recordedBy: actor.id,
        })),
      );
      if (day === now)
        mail = children
          .filter((c) => !leave.some((l) => l.enrolmentId === c.id))
          .map((c) => ({ kind: "absence", enrolmentId: c.id, day, half }));
      return done;
    },
    { student_absence_live: "One of these students is already recorded as away that day. Reload the page." },
  );
  return saved.ok ? { ok: true, mail } : saved;
}

/** Behind the switch: the ticked absences leave the figures; the rows stay, with who removed them. */
export async function removeAbsences(actor: AuthUser, input: RemoveAbsencesInput): Promise<BooksResult> {
  return run(actor.id, "teachers", async (tx) => {
    const access = await classAccess(actor, input.divisionId, today(), tx);
    if (!access || !(await inClass(tx, input.divisionId, [input.enrolmentId]))) return NOT_THERE;
    const { rows } = await absencesOf(input.enrolmentId, access.institutionId, today(), tx);
    const gone = Object.keys(input.gone);
    if (input.seen !== absencesStamp(rows) || gone.some((id) => !rows.some((r) => r.id === id))) return STALE;
    if (gone.length)
      await tx
        .update(studentAbsence)
        .set({ removedAt: new Date(), removedBy: actor.id })
        .where(inArray(studentAbsence.id, gone));
    return done;
  });
}
