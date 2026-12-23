import { asc, eq } from "drizzle-orm";
import { db } from "./client";
import { grade, institution, nextGrade, program } from "./schema";

/** Every grade of every institution, in order; `on`: it, its program and its institution are switched on. */
export function gradeChoices() {
  return db()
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
 * not set. Screen 10 now; re-registration and the year end later.
 */
export async function nextGrades(institutionId: string) {
  const [all, kept] = await Promise.all([
    gradeChoices(),
    db().select().from(nextGrade).where(eq(nextGrade.institutionId, institutionId)),
  ]);
  return all
    .filter((g) => g.institutionId === institutionId)
    .map((g) => {
      const row = kept.find((k) => k.gradeId === g.id);
      const next = row && (row.nextGradeId ? all.find((n) => n.id === row.nextGradeId)! : null);
      return { id: g.id, name: g.name, next };
    });
}
