// Absences as the class and the student's page show them (T6, T7, T9). Every figure is worked out here from the rows and
// the institution's holiday list as it stands now (decision 6; ADR-055). The pages check the reader.
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { stamp } from "@/lib/books/seen";
import { db, type Db, type Tx } from "@/lib/db/client";
import { holidaysOf } from "@/lib/db/hr/leave";
import { emailSend, enrolment, leaveRequest, student, studentAbsence } from "@/lib/db/schema";
import { absenceFigures, counted } from "@/lib/teachers/absences";
import { inClassOn } from "./class";

const live = isNull(studentAbsence.removedAt);
const columns = {
  id: studentAbsence.id,
  day: studentAbsence.day,
  half: studentAbsence.halfDay,
  reason: studentAbsence.reason,
  approved: sql<boolean>`${studentAbsence.requestId} is not null`,
};

/** A child's year (T7): the three figures and the days they count, the newest first. */
export async function absencesOf(enrolmentId: string, institutionId: string, today: string, q: Db | Tx = db()) {
  const rows = await q
    .select(columns)
    .from(studentAbsence)
    .where(and(eq(studentAbsence.enrolmentId, enrolmentId), live))
    .orderBy(desc(studentAbsence.day));
  const holidays = await holidaysOf(institutionId, undefined, q);
  return { figures: absenceFigures(rows, holidays, today), rows: counted(rows, holidays, today) };
}
export type AbsenceRow = Awaited<ReturnType<typeof absencesOf>>["rows"][number];

/** What the page behind the switch was made from, so a save over a changed list is refused. */
export const absencesStamp = (rows: readonly AbsenceRow[]) => stamp(rows.map((r) => [r.id, r.approved]));

const inClass = (divisionId: string, day?: string) => and(eq(enrolment.divisionId, divisionId), inClassOn(day));

/** Days away of every child of a class this year, and who is away today, by enrolment (T6); nobody away is not in it. */
export async function classAbsences(divisionId: string, institutionId: string, today: string) {
  const [rows, holidays] = await Promise.all([
    db()
      .select({ enrolmentId: studentAbsence.enrolmentId, ...columns })
      .from(studentAbsence)
      .innerJoin(enrolment, eq(enrolment.id, studentAbsence.enrolmentId))
      .where(and(inClass(divisionId, today), live)),
    holidaysOf(institutionId),
  ]);
  return new Map(
    [...Map.groupBy(rows, (r) => r.enrolmentId)].map(([id, own]) => [
      id,
      {
        days: absenceFigures(own, holidays, today).away,
        today: counted(own, holidays, today).some((a) => a.day === today),
      },
    ]),
  );
}

/** What became of telling the parents about an absence without leave (T9's "Parent"). */
export type AbsenceMail = { at: Date; failed: boolean } | null;

/** The children of a class recorded away on a day (T9), by name. None on a weekend or a holiday. */
export async function absencesOn(divisionId: string, institutionId: string, day: string) {
  const [rows, holidays] = await Promise.all([
    db()
      .select({
        ...columns,
        enrolmentId: studentAbsence.enrolmentId,
        name: student.fullName,
        recordedAt: studentAbsence.recordedAt,
      })
      .from(studentAbsence)
      .innerJoin(enrolment, eq(enrolment.id, studentAbsence.enrolmentId))
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .where(and(inClass(divisionId), live, eq(studentAbsence.day, day)))
      .orderBy(asc(student.fullName), asc(student.admissionNo)),
    holidaysOf(institutionId, { from: day, to: day }),
  ]);
  const here = counted(rows, holidays, day);
  if (!here.length) return [];
  const ids = here.map((r) => r.enrolmentId);
  const [asked, sends] = await Promise.all([
    waitingOn(ids, day),
    db()
      .select({ id: emailSend.enrolmentId, at: emailSend.sentAt, status: emailSend.status })
      .from(emailSend)
      .where(
        and(
          eq(emailSend.kind, "absence"),
          isNotNull(emailSend.enrolmentId),
          inArray(emailSend.enrolmentId, ids),
          gte(emailSend.sentAt, sql`${day}::date::timestamp at time zone 'Asia/Dubai'`),
        ),
      )
      .orderBy(desc(emailSend.sentAt), asc(emailSend.status)), // "sent" before "failed" within one attempt
  ]);
  return here.map((r) => {
    // the mail of this row, not of one removed before it
    const mail = sends.find((s) => s.id === r.enrolmentId && s.at >= r.recordedAt);
    return {
      ...r,
      asked: !r.approved && asked.has(r.enrolmentId),
      mail: (mail ? { at: mail.at, failed: mail.status === "failed" } : null) as AbsenceMail,
    };
  });
}

/** Which of these children have a request waiting for an answer that covers the day. */
export async function waitingOn(enrolmentIds: string[], day: string, q: Db | Tx = db()) {
  const rows = await q
    .select({ id: leaveRequest.enrolmentId })
    .from(leaveRequest)
    .where(
      and(
        inArray(leaveRequest.enrolmentId, enrolmentIds),
        isNull(leaveRequest.outcome),
        lte(leaveRequest.fromDate, day),
        gte(leaveRequest.toDate, day),
      ),
    );
  return new Set(rows.map((r) => r.id));
}
