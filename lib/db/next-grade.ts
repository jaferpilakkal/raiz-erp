import { asc, eq } from "drizzle-orm";
import { db, type Db, type Tx } from "./client";
import { grade, institution, nextGrade, program } from "./schema";

/** Every grade of every institution, in order; `on`: it, its program and its institution are switched on. */
export function gradeChoices(q: Db | Tx = db()) {
  return q
    .select({
      id: grade.id,
      name: grade.name,
      institutionId: grade.institutionId,
      institution: institution.name,
      gradeOn: grade.isActive,
      programOn: program.isActive,
      institutionOn: institution.isActive,
    })
    .from(grade)
    .innerJoin(program, eq(program.id, grade.programId))
    .innerJoin(institution, eq(institution.id, grade.institutionId))
    .orderBy(asc(institution.name), asc(program.name), asc(grade.sequence))
    .then((rows) =>
      rows.map(({ gradeOn, programOn, institutionOn, ...r }) => ({ ...r, on: gradeOn && programOn && institutionOn })),
    );
}

/**
 * An institution's grades, each with its next grade: the other grade, null for "Leaves (Alumni)", or undefined while
 * not set. For screen 10 and re-registration; the year end later.
 */
export async function nextGrades(institutionId: string, q: Db | Tx = db()) {
  const [all, kept] = await Promise.all([
    gradeChoices(q),
    q.select().from(nextGrade).where(eq(nextGrade.institutionId, institutionId)),
  ]);
  return all
    .filter((g) => g.institutionId === institutionId)
    .map((g) => {
      const row = kept.find((k) => k.gradeId === g.id);
      const next = row && (row.nextGradeId ? all.find((n) => n.id === row.nextGradeId)! : null);
      return { ...g, next };
    });
}
