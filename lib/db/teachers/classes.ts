// Who has a class on a day (stage 2, decision 2): the rows lib/teachers/classes.ts asks for, in two queries.
import { and, asc, eq, exists, gte, inArray, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { cache } from "react";
import { authorize, institutionsFor, type AuthUser } from "@/lib/authz";
import { db, type Db, type Tx } from "@/lib/db/client";
import { itsPerson, notLeft, teachesAt } from "@/lib/db/hr/staff";
import {
  academicYear,
  actingClassTeacher,
  division,
  grade,
  staffEmployment,
  staffLeave,
  staffMember,
} from "@/lib/db/schema";
import { formatClass } from "@/lib/format";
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

const personOfLogin = (userId: string, q: Db | Tx) =>
  q.select({ id: staffMember.id }).from(staffMember).where(eq(staffMember.userId, userId));

export type ClassAccess = { divisionId: string; institutionId: string; as: "teacher" | "cover" };

/**
 * How the reader has a class on a day: as its teacher (the class teacher, or whoever acts for them), or as the
 * coordinator who covers it (gaps 5 and 6). Null for everybody else, and for a class that does not exist: every page and
 * action of T6 to T10 asks this and answers both the same.
 */
export async function classAccess(
  user: AuthUser,
  divisionId: string,
  day: string,
  q: Db | Tx = db(),
): Promise<ClassAccess | null> {
  const [d] = await q
    .select({ institutionId: division.institutionId })
    .from(division)
    .where(eq(division.id, divisionId));
  if (!d) return null;
  const [teaches, covers] = (["class.teach", "class.cover"] as const).map((a) => authorize(user, a, d).ok);
  if (!teaches && !covers) return null;
  const on = await classOfDivision(divisionId, day, q);
  if (!on?.open) return null;
  const at = { divisionId, institutionId: d.institutionId };
  if (teaches && on.teacher) {
    const [me] = await personOfLogin(user.id, q);
    if (me?.id === on.teacher) return { ...at, as: "teacher" };
  }
  return covers && on.coordinator ? { ...at, as: "cover" } : null;
}

export type MyClass = { id: string; label: string };

/**
 * The classes a login teaches on a day, their own before one they act for: the links of "My class". Nobody without the
 * Teacher role has one (decision 15), so nobody else costs a query: the staff frame asks on every request.
 */
export const myClasses = cache(async (user: AuthUser, day: string): Promise<MyClass[]> => {
  if (!user.isActive || !user.grants.some((g) => g.role === "teacher")) return [];
  const [me] = await personOfLogin(user.id, db());
  if (!me) return [];
  const mine = await db()
    .selectDistinct({
      id: division.id,
      institutionId: division.institutionId,
      grade: grade.name,
      name: division.name,
      own: sql<boolean>`${division.classTeacherId} is not distinct from ${me.id}`,
    })
    .from(division)
    .innerJoin(grade, eq(grade.id, division.gradeId))
    .leftJoin(
      actingClassTeacher,
      and(eq(actingClassTeacher.divisionId, division.id), isNull(actingClassTeacher.endedAt)),
    )
    .where(
      and(isNull(division.removedAt), or(eq(division.classTeacherId, me.id), eq(actingClassTeacher.staffId, me.id))),
    )
    .orderBy(asc(grade.name), asc(division.name));
  const on = new Map(
    (
      await Promise.all(
        [...Map.groupBy(mine, (d) => d.institutionId).values()].map((own) =>
          read(
            inArray(
              division.id,
              own.map((d) => d.id),
            ),
            day,
            db(),
          ),
        ),
      )
    ).flatMap((m) => [...m]),
  );
  return mine
    .filter((d) => on.get(d.id)?.teacher === me.id)
    .sort((x, y) => Number(y.own) - Number(x.own))
    .map((d) => ({ id: d.id, label: formatClass(d.grade, d.name) }));
});

export type HeldClass = MyClass & { institutionId: string };

/**
 * Every class the login has on a day, as its teacher or as whoever covers it (`classAccess`, for all of them at once):
 * whose leave requests they answer.
 */
export const heldClasses = cache(async (user: AuthUser, day: string): Promise<HeldClass[]> => {
  if (!user.isActive) return [];
  const mine = new Set((await myClasses(user, day)).map((c) => c.id));
  const covers = institutionsFor(user, "class.cover"); // null: every institution
  if (!mine.size && covers?.length === 0) return [];
  const rows = await db()
    .select({ id: division.id, institutionId: division.institutionId, grade: grade.name, name: division.name })
    .from(division)
    .innerJoin(grade, eq(grade.id, division.gradeId))
    .innerJoin(academicYear, eq(academicYear.id, division.academicYearId))
    .where(
      and(
        isNull(division.removedAt),
        lte(academicYear.startDate, day),
        gte(academicYear.endDate, day),
        covers ? or(inArray(division.institutionId, [...covers]), inArray(division.id, [...mine])) : undefined,
      ),
    )
    .orderBy(asc(grade.sequence), asc(division.name));
  const at = [...new Set(rows.map((r) => r.institutionId))];
  const covered = new Map(
    (
      await Promise.all(
        at
          .filter((institutionId) => authorize(user, "class.cover", { institutionId }).ok)
          .map((institutionId) => classesOn(institutionId, day)),
      )
    ).flatMap((m) => [...m]),
  );
  return rows
    .filter((r) => mine.has(r.id) || covered.get(r.id)?.coordinator)
    .map((r) => ({ id: r.id, institutionId: r.institutionId, label: formatClass(r.grade, r.name) }));
});
