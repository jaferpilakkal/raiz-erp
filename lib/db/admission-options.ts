import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "./client";
import { today } from "./applications";
import { area, grade, institution, institutionProgram, program } from "./schema";
import { formYears } from "./years";

export type AdmissionOptions = {
  /** `years`: the names of the years a form may be for there (`formYears`), oldest first. */
  institutions: { id: string; name: string; years: string[] }[];
  programs: { id: string; name: string; institutionIds: string[] }[];
  grades: { id: string; name: string; programId: string }[];
  areas: { id: string; name: string }[];
};

/** The numbers the parent pages show: the active institutions that have one in Masters. */
export const schoolPhones = () =>
  db()
    .select({ name: institution.name, phone: sql<string>`${institution.phone}` })
    .from(institution)
    .where(and(eq(institution.isActive, true), isNotNull(institution.phone)))
    .orderBy(asc(institution.name));

/**
 * What the admission form's dropdowns offer. An institution with no year open is not offered. `manual`: the office's
 * own form, for the caller's institutions (null: all).
 */
export async function admissionOptions(manual?: {
  institutionIds: readonly string[] | null;
}): Promise<AdmissionOptions> {
  const ids = manual?.institutionIds ?? null;
  const [active, years] = await Promise.all([
    db()
      .select({ id: institution.id, name: institution.name })
      .from(institution)
      .where(and(eq(institution.isActive, true), ids ? inArray(institution.id, [...ids]) : undefined))
      .orderBy(asc(institution.name)),
    formYears(ids, !!manual, today()),
  ]);
  const institutions = active
    .map((i) => ({ ...i, years: years.filter((y) => y.institutionId === i.id).map((y) => y.label) }))
    .filter((i) => i.years.length);
  const links = await db()
    .select({ id: program.id, name: program.name, institutionId: institutionProgram.institutionId })
    .from(program)
    .innerJoin(institutionProgram, eq(institutionProgram.programId, program.id))
    .where(
      and(
        eq(program.isActive, true),
        institutions.length
          ? inArray(
              institutionProgram.institutionId,
              institutions.map((i) => i.id),
            )
          : sql`false`,
      ),
    )
    .orderBy(asc(program.name));
  const programs = new Map<string, { id: string; name: string; institutionIds: string[] }>();
  for (const l of links) {
    const p = programs.get(l.id) ?? { id: l.id, name: l.name, institutionIds: [] };
    p.institutionIds.push(l.institutionId);
    programs.set(l.id, p);
  }
  const grades = await db()
    .select({ id: grade.id, name: grade.name, programId: grade.programId })
    .from(grade)
    .where(eq(grade.isActive, true))
    .orderBy(asc(grade.sequence));
  const areas = await db()
    .select({ id: area.id, name: area.name })
    .from(area)
    .where(eq(area.isActive, true))
    .orderBy(asc(area.name));
  return {
    institutions,
    programs: [...programs.values()],
    grades: grades.filter((g) => programs.has(g.programId)),
    areas,
  };
}
