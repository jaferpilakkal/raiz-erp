// Leave (H6) and the days that are never leave (H13), remaining-portals §1.4.
import { and, asc, desc, eq, exists, gte, inArray, isNotNull, isNull, lte, not, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { nextMonth } from "@/lib/books/dates";
import { stamp } from "@/lib/books/seen";
import { db, type Db, type Tx } from "@/lib/db/client";
import { holiday, staffLeave, staffEmployment, staffMember, userProfile } from "@/lib/db/schema";
import type { LeaveFilters } from "@/lib/validators/hr";
import { beforeRaiz, itsPerson, rolesByUser, teachesAt } from "./staff";

/** An institution's holidays, the first one first; `within` a year when given. */
export const holidaysOf = (institutionId: string, within?: { from: string; to: string }, q: Db | Tx = db()) =>
  q
    .select({ id: holiday.id, from: holiday.fromDate, to: holiday.toDate, name: holiday.name })
    .from(holiday)
    .where(
      and(
        eq(holiday.institutionId, institutionId),
        isNull(holiday.removedAt),
        within && and(lte(holiday.fromDate, within.to), gte(holiday.toDate, within.from)),
      ),
    )
    .orderBy(asc(holiday.fromDate), asc(holiday.id));
export type HolidayRow = Awaited<ReturnType<typeof holidaysOf>>[number];

/**
 * Who a leave can be entered for: the people employed on or after a day. `teacher`: teaches here; `teaches`: here or at
 * the other institution, so HR may enter a long leave.
 */
export const leavePeople = (institutionId: string, since: string) =>
  db()
    .select({
      id: staffEmployment.id,
      name: staffMember.fullName,
      teacher: sql<boolean>`(${exists(teachesAt(institutionId))})`,
      teaches: sql<boolean>`(${exists(teachesAt())})`,
    })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .where(
      and(
        eq(staffEmployment.institutionId, institutionId),
        isNotNull(staffEmployment.joinedOn),
        or(isNull(staffEmployment.lastDay), gte(staffEmployment.lastDay, since)),
        not(beforeRaiz),
      ),
    )
    .orderBy(asc(sql`lower(${staffMember.fullName})`), asc(staffEmployment.id));
export type LeavePerson = Awaited<ReturnType<typeof leavePeople>>[number];

/** What the Verify dialog showed when it was opened. */
export const leaveStamp = (l: { decision: string | null; unpaidFrom: string | null; reason: string | null }) =>
  stamp([l.decision, l.unpaidFrom, l.reason]);

const entered = alias(userProfile, "entered");
const verified = alias(userProfile, "verified");

/** An institution's leaves, the newest first. One still to verify is listed whatever month is asked for. */
export async function leaveList(institutionId: string, f: LeaveFilters & { from: string }) {
  const state = {
    open: isNull(staffLeave.decision),
    paid: inArray(staffLeave.decision, ["paid_medical", "paid_special"]),
    unpaid: eq(staffLeave.decision, "unpaid"),
  };
  const rows = await db()
    .select({
      id: staffLeave.id,
      employmentId: staffLeave.employmentId,
      name: staffMember.fullName,
      from: staffLeave.fromDate,
      to: staffLeave.toDate,
      half: staffLeave.halfDay,
      long: staffLeave.longLeave,
      decision: staffLeave.decision,
      unpaidFrom: staffLeave.unpaidFrom,
      reason: staffLeave.reason,
      enteredById: staffLeave.enteredBy,
      enteredBy: entered.fullName,
      verifiedBy: verified.fullName,
      verifiedAt: staffLeave.verifiedAt,
    })
    .from(staffLeave)
    .innerJoin(staffEmployment, eq(staffEmployment.id, staffLeave.employmentId))
    .innerJoin(staffMember, itsPerson)
    .leftJoin(entered, eq(entered.userId, staffLeave.enteredBy))
    .leftJoin(verified, eq(verified.userId, staffLeave.verifiedBy))
    .where(
      and(
        eq(staffEmployment.institutionId, institutionId),
        isNull(staffLeave.removedAt),
        or(gte(staffLeave.toDate, f.from), isNull(staffLeave.decision)),
        f.person ? eq(staffLeave.employmentId, f.person) : undefined,
        f.state && state[f.state],
      ),
    )
    .orderBy(desc(staffLeave.fromDate), asc(sql`lower(${staffMember.fullName})`), asc(staffLeave.id));
  const roles = await rolesByUser([...new Set(rows.flatMap((r) => r.enteredById ?? []))]);
  return rows.map((r) => ({ ...r, enteredAs: r.enteredById ? (roles.get(r.enteredById) ?? "") : "" }));
}
export type LeaveRow = Awaited<ReturnType<typeof leaveList>>[number];

/** The months "From" offers: from the first leave's to this one, the newest first. */
export async function leaveMonths(institutionId: string, today: string): Promise<string[]> {
  const [first] = await db()
    .select({ day: sql<string | null>`min(${staffLeave.fromDate})` })
    .from(staffLeave)
    .innerJoin(staffEmployment, eq(staffEmployment.id, staffLeave.employmentId))
    .innerJoin(staffMember, itsPerson)
    .where(and(eq(staffEmployment.institutionId, institutionId), isNull(staffLeave.removedAt)));
  const now = today.slice(0, 7);
  const months = [now];
  for (let m = (first.day ?? today).slice(0, 7); m < now; m = nextMonth(m)) months.splice(1, 0, m);
  return months;
}

/** The leaves that touch a year, of one employment (H3) or of several, the newest first; holidays decide what each counts. */
export const leavesOf = (employmentId: string | string[], year: { from: string; to: string }) =>
  db()
    .select({
      employmentId: staffLeave.employmentId,
      from: staffLeave.fromDate,
      to: staffLeave.toDate,
      half: staffLeave.halfDay,
      long: staffLeave.longLeave,
      decision: staffLeave.decision,
    })
    .from(staffLeave)
    .where(
      and(
        inArray(staffLeave.employmentId, [employmentId].flat()),
        isNull(staffLeave.removedAt),
        lte(staffLeave.fromDate, year.to),
        gte(staffLeave.toDate, year.from),
      ),
    )
    .orderBy(desc(staffLeave.fromDate));

/** The institution that employs whoever a leave is of; null for an unknown id. */
export const leaveInstitution = async (id: string): Promise<string | null> =>
  (
    await db()
      .select({ id: staffEmployment.institutionId })
      .from(staffLeave)
      .innerJoin(staffEmployment, eq(staffEmployment.id, staffLeave.employmentId))
      .innerJoin(staffMember, itsPerson)
      .where(eq(staffLeave.id, id))
  )[0]?.id ?? null;
