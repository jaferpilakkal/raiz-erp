// Who has a class on a day (stage 2, decision 2): the rows lib/teachers/classes.ts asks for, in two queries.
import { and, eq, exists, gte, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";
import { db, type Db, type Tx } from "@/lib/db/client";
import { itsPerson, notLeft, teachesAt } from "@/lib/db/hr/staff";
import { academicYear, actingClassTeacher, division, staffEmployment, staffLeave, staffMember } from "@/lib/db/schema";
import { classOn, type ClassOn, type ClassTeacher, type TeacherLeave } from "@/lib/teachers/classes";

async function read(where: SQL, day: string, q: Db | Tx): Promise<Map<string, ClassOn>> {
  const rows = await q
    .select({
      id: division.id,
      institutionId: division.institutionId,
      from: academicYear.startDate,
      to: academicYear.endDate,
      classTeacher: division.classTeacherId,
      actingLeave: actingClassTeacher.leaveId,
      acting: actingClassTeacher.staffId,
    })
    .from(division)
    .innerJoin(academicYear, eq(academicYear.id, division.academicYearId))
    .leftJoin(
      actingClassTeacher,
      and(eq(actingClassTeacher.divisionId, division.id), isNull(actingClassTeacher.endedAt)),
    )
    .where(and(where, isNull(division.removedAt)));
  if (!rows.length) return new Map();

  // the role is the institution's, and a read is of one institution's classes
  const ids = [...new Set(rows.flatMap((r) => [r.classTeacher, r.acting].filter((id) => id !== null)))];
  const people = ids.length
    ? await q
        .select({
          personId: staffMember.id,
          holdsRole: sql<boolean>`(${and(exists(teachesAt(rows[0].institutionId)), notLeft(day))})`,
          id: staffLeave.id,
          from: staffLeave.fromDate,
          to: staffLeave.toDate,
          half: staffLeave.halfDay,
          longLeave: staffLeave.longLeave,
        })
        .from(staffMember)
        .leftJoin(staffEmployment, itsPerson)
        .leftJoin(
          staffLeave,
          and(
            eq(staffLeave.employmentId, staffEmployment.id),
            isNull(staffLeave.removedAt),
            lte(staffLeave.fromDate, day),
            gte(staffLeave.toDate, day),
          ),
        )
        .where(inArray(staffMember.id, ids))
    : [];
  const teachers = new Map<string, ClassTeacher>(
    [...Map.groupBy(people, (p) => p.personId)].map(([personId, own]) => [
      personId,
      { personId, holdsRole: own[0].holdsRole, leaves: own.filter((l) => l.id !== null) as TeacherLeave[] },
    ]),
  );

  return new Map(
    [...Map.groupBy(rows, (r) => r.id)].map(([id, own]) => {
      const [{ from, to, classTeacher }] = own;
      const acting = own.flatMap((r) =>
        r.acting ? [{ leaveId: r.actingLeave!, teacher: teachers.get(r.acting)! }] : [],
      );
      const input = {
        year: { from, to },
        classTeacher: classTeacher ? teachers.get(classTeacher)! : null,
        acting,
      };
      return [id, classOn(input, day)];
    }),
  );
}

/** Every class of an institution that is not removed, by division. */
export const classesOn = (institutionId: string, day: string, q: Db | Tx = db()) =>
  read(eq(division.institutionId, institutionId), day, q);

/** One class; null when there is no such division, or it was removed. */
export const classOfDivision = async (divisionId: string, day: string, q: Db | Tx = db()) =>
  (await read(eq(division.id, divisionId), day, q)).get(divisionId) ?? null;
