// What an institution's records say waits for the coordinator (T1), and the dashboard's other two parts. The lines
// themselves are `lib/teachers/needs`. A fixed number of queries, whatever the number of classes and teachers.
import { and, asc, eq, gt, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { classTeacherOf, itsPerson } from "@/lib/db/hr/staff";
import {
  academicYear,
  actingClassTeacher,
  division,
  enrolment,
  grade,
  hrListItem,
  leaveRequest,
  staffEmployment,
  staffLeave,
  staffMember,
  student,
} from "@/lib/db/schema";
import { formatClass, formatDate } from "@/lib/format";
import { actingClass } from "@/lib/teachers/classes";
import { later, startOfDay, type ClassNeed } from "@/lib/teachers/needs";
import { classesOn } from "./classes";
import { classesOf } from "./list";
import { waiting } from "./requests";

/** The requests waiting for an answer in these classes, with whose they are and the class. */
export const waitingRequests = async (divisionIds: string[]) =>
  divisionIds.length
    ? await db()
        .select({
          id: leaveRequest.id,
          divisionId: sql<string>`${enrolment.divisionId}`,
          name: student.fullName,
          askedAt: leaveRequest.askedAt,
        })
        .from(leaveRequest)
        .innerJoin(enrolment, eq(enrolment.id, leaveRequest.enrolmentId))
        .innerJoin(student, eq(student.id, enrolment.studentId))
        .where(and(waiting, inArray(enrolment.divisionId, divisionIds)))
    : [];

/** An institution's open classes of a day, as `teacherNeeds` reads them. */
export async function officeClasses(institutionId: string, day: string) {
  const [on, rows] = await Promise.all([
    classesOn(institutionId, day),
    db()
      .select({
        divisionId: division.id,
        gradeId: division.gradeId,
        grade: grade.name,
        name: division.name,
        from: academicYear.startDate,
        classTeacherId: division.classTeacherId,
        teacher: staffMember.fullName,
        // when the class last got or lost its teacher, or was made
        changed: sql<string | null>`(select max(c.at) from change_log c where c.table_name = 'division'
          and c.row_id = ${division.id} and (c.action = 'insert' or 'class_teacher_id' = any(c.changed_columns)))`,
      })
      .from(division)
      .innerJoin(grade, eq(grade.id, division.gradeId))
      .innerJoin(academicYear, eq(academicYear.id, division.academicYearId))
      .leftJoin(staffMember, eq(staffMember.id, division.classTeacherId))
      .where(
        and(
          eq(division.institutionId, institutionId),
          isNull(division.removedAt),
          lte(academicYear.startDate, day),
          gte(academicYear.endDate, day),
        ),
      )
      .orderBy(asc(grade.sequence), asc(division.name)),
  ]);
  const people = [...new Set(rows.flatMap((r) => [r.classTeacherId, on.get(r.divisionId)?.teacher].filter(Boolean)))];
  const [asking, leaves] = await Promise.all([
    waitingRequests(rows.map((r) => r.divisionId)),
    people.length
      ? db()
          .select({
            id: staffLeave.id,
            staffId: staffEmployment.staffId,
            from: staffLeave.fromDate,
            half: staffLeave.halfDay,
            long: staffLeave.longLeave,
            enteredAt: staffLeave.enteredAt,
          })
          .from(staffLeave)
          .innerJoin(staffEmployment, eq(staffEmployment.id, staffLeave.employmentId))
          .where(
            and(
              inArray(staffEmployment.staffId, people as string[]),
              isNull(staffLeave.removedAt),
              lte(staffLeave.fromDate, day),
              gte(staffLeave.toDate, day),
            ),
          )
          .orderBy(asc(staffLeave.fromDate))
      : [],
  ]);
  return rows.map((r) => {
    const c = on.get(r.divisionId);
    const asks = asking.filter((w) => w.divisionId === r.divisionId);
    const long = leaves.find((l) => l.staffId === r.classTeacherId && l.long);
    // what gave the class away: the long leave nobody covers, or the full day of whoever has it
    const gone = c?.needsActing ? long : leaves.find((l) => l.staffId === c?.teacher && !l.half);
    const yearStart = startOfDay(r.from);
    const changed = r.changed ? later(yearStart, new Date(r.changed)) : yearStart;
    return {
      divisionId: r.divisionId,
      gradeId: r.gradeId,
      label: formatClass(r.grade, r.name),
      on: c,
      since: !c?.teacher && !c?.needsActing ? changed : gone ? later(startOfDay(gone.from), gone.enteredAt) : yearStart,
      teacher: r.teacher,
      teacherId: r.classTeacherId,
      /** The long leave an acting teacher is named for, where one is asked. */
      leaveId: c?.needsActing ? long!.id : null,
      waiting: asks.length,
      askedAt: asks.length ? later(...asks.map((w) => w.askedAt)) : null,
    } satisfies ClassNeed & Record<string, unknown>;
  });
}

/** An acting teacher to name: what the window of gap 6 sends. */
export type ToName = { divisionId: string; institutionId: string; leaveId: string; staffId: string; label: string };

/** "7:40", UAE time. */
const timeOf = (at: Date) =>
  at.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dubai" }).replace(/^0/, "");
const dayOf = (at: Date) => at.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });

/** T1 for one institution: its classes, who of the teachers is away today, and the long leaves to come. */
export async function academicsToday(institutionId: string, day: string) {
  const leaveOf = () =>
    db()
      .select({
        id: staffLeave.id,
        staffId: staffMember.id,
        name: staffMember.fullName,
        jobTitle: hrListItem.name,
        from: staffLeave.fromDate,
        to: staffLeave.toDate,
        half: staffLeave.halfDay,
        long: staffLeave.longLeave,
        decision: staffLeave.decision,
        enteredAt: staffLeave.enteredAt,
      })
      .from(staffLeave)
      .innerJoin(staffEmployment, eq(staffEmployment.id, staffLeave.employmentId))
      .innerJoin(staffMember, itsPerson)
      .leftJoin(hrListItem, eq(hrListItem.id, staffEmployment.jobTitleId));
  const mine = and(classTeacherOf(institutionId), isNull(staffLeave.removedAt));
  const order = [asc(staffLeave.fromDate), asc(sql`lower(${staffMember.fullName})`), asc(staffLeave.id)];
  const [classes, away, ahead] = await Promise.all([
    officeClasses(institutionId, day),
    leaveOf()
      .where(and(mine, lte(staffLeave.fromDate, day), gte(staffLeave.toDate, day)))
      .orderBy(...order),
    leaveOf()
      .where(and(mine, eq(staffLeave.longLeave, true), gt(staffLeave.fromDate, day)))
      .orderBy(...order),
  ]);
  const [held, places] = ahead.length
    ? await Promise.all([
        classesOf(
          institutionId,
          ahead.map((l) => l.staffId),
          day,
        ),
        db()
          .select({
            leaveId: actingClassTeacher.leaveId,
            name: staffMember.fullName,
            grade: grade.name,
            division: division.name,
          })
          .from(actingClassTeacher)
          .innerJoin(staffMember, eq(staffMember.id, actingClassTeacher.staffId))
          .innerJoin(division, eq(division.id, actingClassTeacher.divisionId))
          .innerJoin(grade, eq(grade.id, division.gradeId))
          .where(
            and(
              eq(actingClassTeacher.institutionId, institutionId),
              isNull(actingClassTeacher.endedAt),
              inArray(
                actingClassTeacher.leaveId,
                ahead.map((l) => l.id),
              ),
            ),
          ),
      ])
    : [[], []];

  const toName: ToName[] = classes.flatMap((c) =>
    c.leaveId
      ? [{ divisionId: c.divisionId, institutionId, leaveId: c.leaveId, staffId: c.teacherId!, label: c.label }]
      : [],
  );
  const coming = ahead.map((l) => {
    const named = places.filter((p) => p.leaveId === l.id);
    const room = named.length
      ? undefined
      : actingClass(
          held.filter((h) => h.staffId === l.staffId),
          l,
          day,
        );
    if (room)
      toName.push({
        divisionId: room.divisionId,
        institutionId,
        leaveId: l.id,
        staffId: l.staffId,
        label: room.label,
      });
    const acts = named.map((p) => ` ${p.name} acts for ${formatClass(p.grade, p.division)}`).join(".");
    return {
      id: l.id,
      name: l.name,
      text: `On long leave ${formatDate(l.from)} to ${formatDate(l.to)}.${room ? ` Nobody acts for ${room.label} yet` : acts}`,
      /** The class to name an acting teacher for. */
      nameFor: room?.divisionId ?? null,
    };
  });
  return {
    classes,
    toName,
    coming,
    away: away.map((l) => ({
      ...l,
      classTeacherOf: classes.find((c) => c.teacherId === l.staffId)?.label ?? null,
      entered: dayOf(l.enteredAt) === day ? timeOf(l.enteredAt) : null,
    })),
  };
}
