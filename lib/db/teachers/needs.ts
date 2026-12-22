// What an institution's records say waits for the coordinator (T1), and the dashboard's other two parts. The lines
// themselves are `lib/teachers/needs`. A fixed number of queries, whatever the number of classes and teachers.
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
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
import { later, startOfDay, type ClassNeed, type ToName } from "@/lib/teachers/needs";
import { classesOn } from "./classes";
import { classesOf } from "./list";
import { waiting } from "./requests";

/**
 * The requests waiting for an answer in these classes, with whose they are and the class. `since`: when whoever has the
 * class today got it, as its teacher or as the one acting for them.
 */
export const waitingRequests = async (divisionIds: string[], day: string) =>
  divisionIds.length
    ? await db()
        .select({
          id: leaveRequest.id,
          divisionId: sql<string>`${enrolment.divisionId}`,
          name: student.fullName,
          askedAt: leaveRequest.askedAt,
          since: sql`greatest(${division.classTeacherSince}::timestamp at time zone 'Asia/Dubai',
            (select max(greatest(a.named_at, l.from_date::timestamp at time zone 'Asia/Dubai')) from acting_class_teacher a
              join staff_leave l on l.id = a.leave_id where a.division_id = ${division.id} and a.ended_at is null
              and l.removed_at is null and l.from_date <= ${day} and l.to_date >= ${day}))`.mapWith((v) =>
            v === null ? null : new Date(v),
          ),
        })
        .from(leaveRequest)
        .innerJoin(enrolment, eq(enrolment.id, leaveRequest.enrolmentId))
        .innerJoin(division, eq(division.id, enrolment.divisionId))
        .innerJoin(student, eq(student.id, enrolment.studentId))
        .where(and(waiting, inArray(enrolment.divisionId, divisionIds)))
    : [];

/** An institution's open classes of a day, but for when a class without its acting teacher came up (`officeNeeds`). */
async function openClasses(institutionId: string, day: string) {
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
        // when the class last got or lost its teacher, or was made
        changed: sql<string | null>`(select max(c.at) from change_log c where c.table_name = 'division'
          and c.row_id = ${division.id} and (c.action = 'insert' or 'class_teacher_id' = any(c.changed_columns)))`,
      })
      .from(division)
      .innerJoin(grade, eq(grade.id, division.gradeId))
      .innerJoin(academicYear, eq(academicYear.id, division.academicYearId))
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
  const people = [...new Set(rows.flatMap((r) => on.get(r.divisionId)?.teacher ?? []))];
  const [asking, leaves] = await Promise.all([
    waitingRequests(
      rows.map((r) => r.divisionId),
      day,
    ),
    people.length
      ? db()
          .select({
            staffId: staffEmployment.staffId,
            from: staffLeave.fromDate,
            half: staffLeave.halfDay,
            enteredAt: staffLeave.enteredAt,
          })
          .from(staffLeave)
          .innerJoin(staffEmployment, eq(staffEmployment.id, staffLeave.employmentId))
          .where(
            and(
              inArray(staffEmployment.staffId, people),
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
    // what gave the class to the coordinator: the full day of whoever has it
    const gone = leaves.find((l) => l.staffId === c?.teacher && !l.half);
    const yearStart = startOfDay(r.from);
    const changed = r.changed ? later(yearStart, new Date(r.changed)) : yearStart;
    return {
      divisionId: r.divisionId,
      gradeId: r.gradeId,
      label: formatClass(r.grade, r.name),
      on: c,
      since: !c?.teacher && !c?.needsActing ? changed : gone ? later(startOfDay(gone.from), gone.enteredAt) : yearStart,
      teacherId: r.classTeacherId,
      waiting: asks.length,
      askedAt: asks.length ? later(...asks.map((w) => w.askedAt)) : null,
    } satisfies ClassNeed & Record<string, unknown>;
  });
}

/** The long leaves of the teachers list, under way or to come, each with who acts and the class nobody acts for yet. */
async function longLeaves(institutionId: string, day: string) {
  const leaves = await db()
    .select({
      id: staffLeave.id,
      staffId: staffMember.id,
      name: staffMember.fullName,
      from: staffLeave.fromDate,
      to: staffLeave.toDate,
      enteredAt: staffLeave.enteredAt,
    })
    .from(staffLeave)
    .innerJoin(staffEmployment, eq(staffEmployment.id, staffLeave.employmentId))
    .innerJoin(staffMember, itsPerson)
    .where(
      and(
        classTeacherOf(institutionId),
        isNull(staffLeave.removedAt),
        eq(staffLeave.longLeave, true),
        gte(staffLeave.toDate, day),
      ),
    )
    .orderBy(asc(staffLeave.fromDate), asc(sql`lower(${staffMember.fullName})`), asc(staffLeave.id));
  if (!leaves.length) return [];
  const [held, places] = await Promise.all([
    classesOf(
      institutionId,
      leaves.map((l) => l.staffId),
      day,
    ),
    db()
      .select({
        leaveId: actingClassTeacher.leaveId,
        divisionId: actingClassTeacher.divisionId,
        endedAt: actingClassTeacher.endedAt,
        /** Still on the teachers list: whoever left acts for nobody, also before the daily run ends the place. */
        holds: sql<boolean>`(${classTeacherOf(institutionId)})`,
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
          inArray(
            actingClassTeacher.leaveId,
            leaves.map((l) => l.id),
          ),
        ),
      ),
  ]);
  return leaves.map((l) => {
    const own = places.filter((p) => p.leaveId === l.id);
    const acts = own.filter((p) => !p.endedAt && p.holds);
    // a leave over the turn of a year touches a class of each: the next one without anybody acting
    const mine = held.filter((h) => h.staffId === l.staffId && !acts.some((p) => p.divisionId === h.divisionId));
    const room = actingClass(mine, l, day);
    const ended = own.flatMap((p) => (p.divisionId === room?.divisionId && p.endedAt ? [p.endedAt] : []));
    const toName: ToName | null = room
      ? {
          divisionId: room.divisionId,
          institutionId,
          leaveId: l.id,
          staffId: l.staffId,
          name: l.name,
          label: room.label,
          from: l.from,
          to: l.to,
          since: later(l.enteredAt, ...ended),
        }
      : null;
    return { ...l, acts, toName };
  });
}

/** What `teacherNeeds` reads for one institution: the dashboard's lines and the bell's items. */
export async function officeNeeds(institutionId: string, day: string) {
  const [open, long] = await Promise.all([openClasses(institutionId, day), longLeaves(institutionId, day)]);
  const toName = long.flatMap((l) => l.toName ?? []);
  const classes = open.map((c) => {
    // nobody acts: the coordinator has it from the first day of the leave, or since the acting place ended
    const t = c.on?.needsActing && toName.find((n) => n.divisionId === c.divisionId && n.from <= day);
    return t ? { ...c, since: later(startOfDay(t.from), t.since) } : c;
  });
  return { classes, toName, long };
}

/** "7:40", UAE time. */
const timeOf = (at: Date) =>
  at.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dubai" }).replace(/^0/, "");
const dayOf = (at: Date) => at.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });

/** T1 for one institution: its classes, who of the teachers is away today, and the long leaves to come. */
export async function academicsToday(institutionId: string, day: string) {
  const [{ classes, toName, long }, away] = await Promise.all([
    officeNeeds(institutionId, day),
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
      .leftJoin(hrListItem, eq(hrListItem.id, staffEmployment.jobTitleId))
      .where(
        and(
          classTeacherOf(institutionId),
          isNull(staffLeave.removedAt),
          lte(staffLeave.fromDate, day),
          gte(staffLeave.toDate, day),
        ),
      )
      .orderBy(asc(staffLeave.fromDate), asc(sql`lower(${staffMember.fullName})`), asc(staffLeave.id)),
  ]);
  return {
    classes,
    toName,
    coming: long
      .filter((l) => l.from > day)
      .map((l) => {
        const who = l.acts.map((p) => `${p.name} acts for ${formatClass(p.grade, p.division)}`);
        if (l.toName) who.push(`Nobody acts for ${l.toName.label} yet`);
        return {
          id: l.id,
          name: l.name,
          text: [`On long leave ${formatDate(l.from)} to ${formatDate(l.to)}`, ...who].join(". "),
        };
      }),
    away: away.map((l) => ({
      ...l,
      classTeacherOf: classes.find((c) => c.teacherId === l.staffId)?.label ?? null,
      entered: dayOf(l.enteredAt) === day ? timeOf(l.enteredAt) : null,
    })),
  };
}
