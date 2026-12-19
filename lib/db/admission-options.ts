import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "./client";
import { today } from "./applications";
import { area, grade, institution, program } from "./schema";
import { formYears } from "./years";

export type AdmissionOptions = {
  /** `years`: the names of the years a form may be for there (`formYears`), oldest first. */
  institutions: { id: string; name: string; years: string[] }[];
  programs: { id: string; name: string; institutionId: string }[];
  grades: { id: string; name: string; programId: string }[];
  areas: { id: string; name: string; institutionId: string }[];
};

/** The numbers the parent pages show: the active institutions that have one in Masters. */
export const schoolPhones = () =>
  db()
    .select({ name: institution.name, phone: sql<string>`${institution.phone}` })
    .from(institution)
    .where(and(eq(institution.isActive, true), isNotNull(institution.phone)))
    .orderBy(asc(institution.name));

/**
 * What the admission form's dropdowns offer: each institution's own programs, grades and areas. An institution with no
 * year open is not offered. `manual`: the office's own form, for the caller's institutions (null: all).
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
  const offered = institutions.map((i) => i.id);
  const [programs, grades, areas] = offered.length
    ? await Promise.all([
        db()
          .select({ id: program.id, name: program.name, institutionId: program.institutionId })
          .from(program)
          .where(and(eq(program.isActive, true), inArray(program.institutionId, offered)))
          .orderBy(asc(program.name)),
        db()
          .select({ id: grade.id, name: grade.name, programId: grade.programId })
          .from(grade)
          .innerJoin(program, eq(program.id, grade.programId))
          .where(and(eq(grade.isActive, true), eq(program.isActive, true), inArray(grade.institutionId, offered)))
          .orderBy(asc(grade.sequence)),
        db()
          .select({ id: area.id, name: area.name, institutionId: area.institutionId })
          .from(area)
          .where(and(eq(area.isActive, true), inArray(area.institutionId, offered)))
          .orderBy(asc(area.name)),
      ])
    : [[], [], []];
  return { institutions, programs, grades, areas };
}
