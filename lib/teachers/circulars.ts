// What a circular's "For" column says (T5), pure.
import { formatClass, formatGrade } from "@/lib/format";

/** One row of a circular's audience: a whole grade, or one class of it (`division`). Rows come in grade order. */
export type Audience = { grade: string; division: string | null };

const listed = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** "Grades 1 to 5" for three or more in a row, else "Grades 1, 3 and 5"; other names are listed. */
function gradesText(names: string[]) {
  const n = names.map((name) => Number(/^GRADE-(\d+)$/.exec(name)?.[1]));
  if (names.length < 2 || n.some(Number.isNaN)) return listed(names.map(formatGrade));
  const run = n.length > 2 && n.every((x, i) => i === 0 || x === n[i - 1]! + 1);
  return `Grades ${run ? `${n[0]} to ${n.at(-1)}` : listed(n.map(String))}`;
}

export function forText(readers: "parents" | "teachers", audience: readonly Audience[]): string {
  if (readers === "teachers") return "All teachers";
  if (!audience.length) return "Everyone";
  const grades = gradesText(audience.filter((a) => !a.division).map((a) => a.grade));
  const classes = audience.filter((a) => a.division).map((a) => formatClass(a.grade, a.division));
  return [grades, ...classes].filter(Boolean).join(", ");
}
