// Appraisals and warnings (H10, H11).
import { and, asc, desc, eq, exists, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, type Db, type Tx } from "@/lib/db/client";
import {
  appraisal,
  hrListItem,
  institution,
  staffAccess,
  staffEmployment,
  staffMember,
  staffWarning,
  userProfile,
} from "@/lib/db/schema";
import type { AppraisalSnapshot } from "@/lib/documents/appraisal";
import { pointsFor, type Held, type Mark } from "@/lib/hr/appraisal";
import { employedOn, itsPerson, rolesByUser, teachesAt } from "./staff";

const started = sql`coalesce(${appraisal.finishedOn}, ${appraisal.startedOn})`;
/** The year an appraisal is listed under: the one it was finished in, else the one it was started in. */
const yearOf = sql<string>`to_char(${started}, 'YYYY')`;
const filled = alias(userProfile, "filled");
const title = alias(hrListItem, "title");

/** The roles of people's logins, each where it is held: they decide who fills in. */
export async function heldBy(userIds: string[], q: Db | Tx = db()) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return new Map<string, Held>();
  const rows = await q
    .select({ userId: staffAccess.userId, role: staffAccess.role, institutionId: staffAccess.institutionId })
    .from(staffAccess)
    .where(inArray(staffAccess.userId, ids));
  return new Map<string, Held>(ids.map((id) => [id, rows.filter((r) => r.userId === id)]));
}

const columns = {
  id: appraisal.id,
  employmentId: appraisal.employmentId,
  userId: staffMember.userId,
  name: staffMember.fullName,
  jobTitle: title.name,
  institutionId: staffEmployment.institutionId,
  from: sql<string>`to_char(${appraisal.fromMonth}, 'YYYY-MM')`,
  to: sql<string>`to_char(${appraisal.toMonth}, 'YYYY-MM')`,
  state: appraisal.state,
  startedOn: appraisal.startedOn,
  marks: sql<Mark[] | null>`${appraisal.marks}`,
  wentWell: appraisal.wentWell,
  improve: appraisal.improve,
  filledOn: appraisal.filledOn,
  filledBy: filled.fullName,
  filledById: appraisal.filledBy,
  note: appraisal.note,
  finishedOn: appraisal.finishedOn,
  snapshot: sql<AppraisalSnapshot | null>`${appraisal.snapshot}`,
  movedAt: appraisal.movedAt,
};

async function read(where: SQL | undefined, q: Db | Tx = db()) {
  const rows = await q
    .select(columns)
    .from(appraisal)
    .innerJoin(staffEmployment, eq(staffEmployment.id, appraisal.employmentId))
    .innerJoin(staffMember, itsPerson)
    .innerJoin(title, eq(title.id, staffEmployment.jobTitleId))
    .leftJoin(filled, eq(filled.userId, appraisal.filledBy))
    .where(where)
    .orderBy(asc(appraisal.state), desc(started), asc(sql`lower(${staffMember.fullName})`), asc(appraisal.id));
  const held = await heldBy(
    rows.flatMap((r) => r.userId ?? []),
    q,
  );
  return rows.map((r) => ({ ...r, held: (r.userId && held.get(r.userId)) || ([] as Held) }));
}
export type AppraisalRow = Awaited<ReturnType<typeof read>>[number];

/** A year's appraisals of everybody employed or teaching at an institution, the open ones first. Who sees which is the page's. */
export const appraisalList = (institutionId: string, year: string) =>
  read(and(or(eq(staffEmployment.institutionId, institutionId), exists(teachesAt(institutionId))), eq(yearOf, year)));
export const appraisalOf = async (id: string, q?: Db | Tx) => (await read(eq(appraisal.id, id), q))[0] ?? null;
export const appraisalsOf = (employmentId: string) => read(eq(appraisal.employmentId, employmentId));
export const appraisalsToFill = () => read(eq(appraisal.state, "to_fill"));

/** The years the lists offer, the newest first: this one and those that have something. */
export async function appraisalYears(institutionId: string, today: string): Promise<string[]> {
  const rows = await db()
    .selectDistinct({ year: yearOf })
    .from(appraisal)
    .innerJoin(staffEmployment, eq(staffEmployment.id, appraisal.employmentId))
    .innerJoin(staffMember, itsPerson)
    .where(or(eq(staffEmployment.institutionId, institutionId), exists(teachesAt(institutionId))));
  return [...new Set([today.slice(0, 4), ...rows.map((r) => r.year)])].sort().reverse();
}

/** The points a person is marked on, as HR's list has them now (H13). */
export const pointsOf = (institutionId: string, held: Held, q: Db | Tx = db()) =>
  q
    .select({ id: hrListItem.id, name: hrListItem.name })
    .from(hrListItem)
    .where(
      and(
        eq(hrListItem.institutionId, institutionId),
        eq(hrListItem.kind, pointsFor(held)),
        eq(hrListItem.isActive, true),
      ),
    )
    .orderBy(asc(hrListItem.sort), asc(sql`lower(${hrListItem.name})`));

/** Who holds a role at an institution, by name: "Maryam Example". */
export const holdersOf = async (institutionIds: string[], role: "academic_coordinator" | "hr") =>
  institutionIds.length
    ? await db()
        .select({ name: userProfile.fullName, institutionId: staffAccess.institutionId })
        .from(staffAccess)
        .innerJoin(userProfile, eq(userProfile.userId, staffAccess.userId))
        .where(
          and(
            inArray(staffAccess.institutionId, institutionIds),
            eq(staffAccess.role, role),
            eq(userProfile.isActive, true),
          ),
        )
        .orderBy(asc(userProfile.fullName))
    : [];

const added = alias(userProfile, "added");
async function warnings(where: SQL | undefined, q: Db | Tx = db()) {
  const rows = await q
    .select({
      id: staffWarning.id,
      employmentId: staffWarning.employmentId,
      name: staffMember.fullName,
      givenOn: staffWarning.givenOn,
      reason: staffWarning.reason,
      hasFile: sql<boolean>`(${staffWarning.path} is not null)`,
      addedBy: added.fullName,
      addedById: staffWarning.addedBy,
    })
    .from(staffWarning)
    .innerJoin(staffEmployment, eq(staffEmployment.id, staffWarning.employmentId))
    .innerJoin(staffMember, itsPerson)
    .leftJoin(added, eq(added.userId, staffWarning.addedBy))
    .where(and(isNull(staffWarning.removedAt), where))
    .orderBy(desc(staffWarning.givenOn), desc(staffWarning.addedAt), asc(staffWarning.id));
  const roles = await rolesByUser([...new Set(rows.flatMap((r) => r.addedById ?? []))]);
  return rows.map((r) => ({ ...r, addedAs: r.addedById ? (roles.get(r.addedById) ?? "") : "" }));
}
export type WarningRow = Awaited<ReturnType<typeof warnings>>[number];
const warningYear = sql<string>`to_char(${staffWarning.givenOn}, 'YYYY')`;
export const warningList = (institutionId: string, year: string) =>
  warnings(and(eq(staffEmployment.institutionId, institutionId), eq(warningYear, year)));
export const warningsOf = (employmentId: string, q?: Db | Tx) =>
  warnings(eq(staffWarning.employmentId, employmentId), q);
export async function warningYears(institutionId: string, today: string): Promise<string[]> {
  const rows = await db()
    .selectDistinct({ year: warningYear })
    .from(staffWarning)
    .innerJoin(staffEmployment, eq(staffEmployment.id, staffWarning.employmentId))
    .innerJoin(staffMember, itsPerson)
    .where(and(eq(staffEmployment.institutionId, institutionId), isNull(staffWarning.removedAt)));
  return [...new Set([today.slice(0, 4), ...rows.map((r) => r.year)])].sort().reverse();
}

/** A warning's file, with whose it is; null when there is none. */
export async function warningFile(id: string) {
  const [w] = await db()
    .select({ path: staffWarning.path, userId: staffMember.userId, institutionId: staffEmployment.institutionId })
    .from(staffWarning)
    .innerJoin(staffEmployment, eq(staffEmployment.id, staffWarning.employmentId))
    .innerJoin(staffMember, itsPerson)
    .where(and(eq(staffWarning.id, id), isNull(staffWarning.removedAt)));
  return w ?? null;
}

/** What the PDF's head shows of an institution. */
export const schoolOf = async (tx: Tx, id: string) =>
  (await tx.select({ name: institution.name, logo: institution.logoPath }).from(institution).where(eq(institution.id, id)))[0]; // prettier-ignore

/** Whoever can have an appraisal started: employed here today, with the roles that decide who fills it in. */
export async function appraisalPeople(institutionId: string, today: string) {
  const rows = await db()
    .select({ id: staffEmployment.id, name: staffMember.fullName, userId: staffMember.userId })
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .where(
      and(eq(staffEmployment.institutionId, institutionId), isNotNull(staffEmployment.joinedOn), employedOn(today)),
    )
    .orderBy(asc(sql`lower(${staffMember.fullName})`), asc(staffEmployment.id));
  const held = await heldBy(rows.flatMap((r) => r.userId ?? []));
  return rows.map((r) => ({ ...r, held: (r.userId && held.get(r.userId)) || ([] as Held) }));
}
