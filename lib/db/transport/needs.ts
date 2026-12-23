// What an institution's records say waits for the transport coordinator (R1): the dashboard, the bell and the menu's
// numbers. The lines are `lib/transport/needs`; who is "Not assigned" is the Students page's own answer.
import { and, asc, eq, gte, inArray, isNotNull, isNull, notInArray, or, sql } from "drizzle-orm";
import { institutionsFor, type AuthUser } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { academicYear, enrolment, family, feePlan, student, transportRequest } from "@/lib/db/schema";
import { openingYears } from "@/lib/db/years";
import { listDay } from "@/lib/transport/places";
import { transportNeeds, type Mark } from "@/lib/transport/needs";
import { placedFrom } from "./places";
import { transportRequests } from "./requests";
import { transportStudents } from "./students";

/** Still to use transport on `day`: `usesOn`, asked of the database. */
const usesFrom = (day: string) =>
  and(
    eq(enrolment.transportOptIn, true),
    inArray(enrolment.status, ["approved", "enrolled"]),
    or(isNull(enrolment.transportUntil), gte(enrolment.transportUntil, day)),
  );

/** The marks of every year that is not over, this one and the next (gaps 7 and 9), by name. */
async function marksOf(institutionId: string, day: string): Promise<Mark[]> {
  const rows = await db()
    .select({
      enrolmentId: enrolment.id,
      name: student.fullName,
      check: enrolment.transportCheck,
      on: enrolment.transportCheckOn,
      villa: family.villaDetails,
      yearLabel: academicYear.label,
      from: academicYear.startDate,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(family, eq(family.id, student.familyId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(
      and(
        eq(enrolment.institutionId, institutionId),
        isNotNull(enrolment.transportCheck),
        usesFrom(day),
        gte(academicYear.endDate, day),
      ),
    )
    .orderBy(asc(sql`lower(${student.fullName})`), asc(academicYear.startDate));
  return rows.map(({ from, check, on, ...r }) => ({ ...r, check: check!, on: on!, coming: from > day }));
}

/** One institution's dashboard: who uses transport, who has no place, what waits to be answered and the lines. */
export async function transportOpen(institutionId: string, day = today()) {
  const [children, { waiting }, marks] = await Promise.all([
    transportStudents(institutionId, day),
    transportRequests(institutionId),
    marksOf(institutionId, day),
  ]);
  const unassigned = children.filter((c) => !c.place);
  const needs = transportNeeds({ institutionId, waiting, unassigned, marks }, day);
  return { students: children.length, unassigned: unassigned.length, waiting: waiting.length, needs };
}

/**
 * The menu's two numbers, asked on every request: a login without the right costs no query, anybody else three (the
 * opening years and two counts), whatever the number of children.
 */
export async function pendingTransport(user: AuthUser, day = today()) {
  const at = institutionsFor(user, "transport.manage");
  if (!user.isActive || at?.length === 0) return { unassigned: 0, transportRequests: 0 };
  const years = await openingYears(at, day);
  const count = sql<number>`count(*)::int`;
  const [unassigned, requests] = await Promise.all([
    years.length
      ? db()
          .select({ n: count })
          .from(enrolment)
          .innerJoin(feePlan, and(eq(feePlan.id, enrolment.feePlanId), isNotNull(feePlan.frozenAt)))
          .where(
            or(
              ...years.map((y) => {
                const list = listDay(y, day);
                return and(
                  eq(enrolment.academicYearId, y.id),
                  usesFrom(list),
                  notInArray(enrolment.id, placedFrom(list)),
                );
              }),
            ),
          )
      : [],
    db()
      .select({ n: count })
      .from(transportRequest)
      .where(and(isNull(transportRequest.outcome), at ? inArray(transportRequest.institutionId, at) : undefined)),
  ]);
  return { unassigned: unassigned[0]?.n ?? 0, transportRequests: requests[0]!.n };
}
