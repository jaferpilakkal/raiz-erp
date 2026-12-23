// Circulars for parents and for teachers (T5, T11; decision 9).
import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import { db, type Db, type Tx } from "@/lib/db/client";
import { circular, circularAudience, circularRead, division, grade, institution, program } from "@/lib/db/schema";

const newest = [desc(circular.postedAt), desc(circular.id)];

/** The institution a circular was posted in; null for an unknown one. */
export async function circularInstitution(id: string): Promise<string | null> {
  const [r] = await db().select({ at: circular.institutionId }).from(circular).where(eq(circular.id, id));
  return r?.at ?? null;
}

/** Whom these circulars are for, in grade and class order. */
export const audienceOf = (circularIds: string[], q: Db | Tx = db()) =>
  q
    .select({
      circularId: circularAudience.circularId,
      gradeId: circularAudience.gradeId,
      divisionId: circularAudience.divisionId,
      grade: grade.name,
      division: division.name,
    })
    .from(circularAudience)
    .innerJoin(grade, eq(grade.id, circularAudience.gradeId))
    .innerJoin(program, eq(program.id, grade.programId))
    .leftJoin(division, eq(division.id, circularAudience.divisionId))
    .where(inArray(circularAudience.circularId, circularIds))
    .orderBy(asc(program.name), asc(grade.sequence), asc(division.name));

/** T5: one institution's circulars for these readers, the newest first, the withdrawn ones included. */
export async function circularList(institutionId: string, readers: "parents" | "teachers") {
  const rows = await db()
    .select()
    .from(circular)
    .where(and(eq(circular.institutionId, institutionId), eq(circular.readers, readers)))
    .orderBy(...newest);
  const audience = rows.length ? await audienceOf(rows.map((r) => r.id)) : [];
  return rows.map((r) => ({ ...r, audience: audience.filter((a) => a.circularId === r.id) }));
}
export type CircularRow = Awaited<ReturnType<typeof circularList>>[number];

/**
 * The grades and classes a circular of this year may be for. `keep`: what it names already, offered even once switched
 * off or removed.
 */
export async function circularChoices(
  institutionId: string,
  yearId: string,
  keep: { gradeId: string; divisionId: string | null }[] = [],
  q: Db | Tx = db(),
) {
  const kept = {
    grades: keep.map((k) => k.gradeId),
    divisions: keep.flatMap((k) => k.divisionId ?? []),
  };
  const [grades, divisions] = await Promise.all([
    q
      .select({ id: grade.id, name: grade.name })
      .from(grade)
      .innerJoin(program, eq(program.id, grade.programId))
      .where(
        and(
          eq(grade.institutionId, institutionId),
          or(and(eq(grade.isActive, true), eq(program.isActive, true)), inArray(grade.id, kept.grades)),
        ),
      )
      .orderBy(asc(program.name), asc(grade.sequence)),
    q
      .select({ id: division.id, gradeId: division.gradeId, grade: grade.name, name: division.name })
      .from(division)
      .innerJoin(grade, eq(grade.id, division.gradeId))
      .innerJoin(program, eq(program.id, grade.programId))
      .where(
        and(
          eq(division.institutionId, institutionId),
          eq(division.academicYearId, yearId),
          or(isNull(division.removedAt), inArray(division.id, kept.divisions)),
        ),
      )
      .orderBy(asc(program.name), asc(grade.sequence), asc(division.name)),
  ]);
  return { grades, divisions };
}

/**
 * My page (T11) and the bell: the live teachers' circulars where the reader teaches, posted after `since` if given; null
 * for a login that teaches nowhere.
 */
export async function myCirculars(user: Pick<AuthUser, "id" | "grants">, since?: Date) {
  const at = user.grants.filter((g) => g.role === "teacher").map((g) => g.institutionId);
  if (!at.length) return null;
  const rows = await db()
    .select({
      id: circular.id,
      title: circular.title,
      text: circular.text,
      fileName: circular.fileName,
      link: circular.link,
      sender: circular.sender,
      postedAt: circular.postedAt,
      institutionName: institution.name,
      fresh: sql<boolean>`not exists (select 1 from ${circularRead} where ${circularRead.circularId} = "circular"."id" and ${circularRead.userId} = ${user.id})`,
    })
    .from(circular)
    .innerJoin(institution, eq(institution.id, circular.institutionId))
    .where(
      and(
        eq(circular.readers, "teachers"),
        isNull(circular.withdrawnAt),
        inArray(circular.institutionId, at),
        since ? gt(circular.postedAt, since) : undefined,
      ),
    )
    .orderBy(...newest);
  return { several: new Set(at).size > 1, rows };
}

/** A circular's file and what decides who may open it; null for an unknown circular. */
export async function circularFile(id: string) {
  const [r] = await db()
    .select({
      path: circular.path,
      institutionId: circular.institutionId,
      readers: circular.readers,
      withdrawnAt: circular.withdrawnAt,
    })
    .from(circular)
    .where(eq(circular.id, id));
  return r ?? null;
}

/**
 * For the parents' portal of stage 4 (decision 14, no screen yet): the live circulars for this enrolment's institution
 * and year, naming nobody, its grade or its class. A child who left sees none posted after that day.
 */
export async function circularsOfEnrolment(enrolmentId: string) {
  const audience = sql`select 1 from circular_audience a where a.circular_id = "circular"."id"`;
  const rows = await db().execute<{ id: string }>(sql`
    select "circular"."id" from circular join enrolment e on e.id = ${enrolmentId}
      and e.institution_id = "circular".institution_id and e.academic_year_id = "circular".academic_year_id
    where "circular".readers = 'parents' and "circular".withdrawn_at is null
      and (not exists (${audience})
        or exists (${audience} and a.grade_id = e.grade_id and (a.division_id is null or a.division_id = e.division_id)))
      and (e.status not in ('withdrawn', 'completed')
        or ("circular".posted_at at time zone 'Asia/Dubai')::date <= e.status_effective_date)`);
  if (!rows.length) return [];
  return db()
    .select()
    .from(circular)
    .where(
      inArray(
        circular.id,
        [...rows].map((r) => r.id),
      ),
    )
    .orderBy(...newest);
}
