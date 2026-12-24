// "Move a whole class" (stage 5, Y7), pure: what each child of this year's class does when the class goes to one of
// next year's, and where a class's children came from.
import { formatClass, formatGrade } from "@/lib/format";

export type MovingChild = {
  gradeId: string;
  grade: string;
  /** Where the child goes, as re-registration reads it: null when they finish, undefined while that is not set. */
  next: { gradeId: string; grade: string } | null | undefined;
  answer: "re_register" | "not_coming_back" | null;
  /** Their form waits for the office; an answer whose form does not was rejected. */
  waits: boolean;
  /** Next year's place at the institution the class is moved in, once it is approved. */
  place?: { gradeId: string; grade: string; divisionId: string | null };
};

/** In the order the window counts them; the first moves now. */
const WHY = [
  "moves",
  "has_class",
  "waits",
  "rejected",
  "not_answered",
  "other_grade",
  "stays",
  "not_coming_back",
] as const;
export type Why = (typeof WHY)[number];

/** What one child does when their class is moved to a class of `to`, and the words the window counts them under. */
export function moveOf(c: MovingChild, to: { gradeId: string; grade: string }): { why: Why; label: string } {
  const other = (goes: { gradeId: string; grade: string } | null | undefined) =>
    goes?.gradeId === c.gradeId
      ? { why: "stays" as const, label: `Stays in ${formatGrade(c.grade)}` }
      : {
          why: "other_grade" as const,
          label: goes ? `Goes to ${formatGrade(goes.grade)}` : goes === null ? "Finishes" : "Next grade not set",
        };
  if (c.place) {
    if (c.place.gradeId !== to.gradeId) return other(c.place);
    return c.place.divisionId
      ? { why: "has_class", label: "Has a class already" }
      : { why: "moves", label: `Approved for ${formatGrade(to.grade)}: they move now` };
  }
  if (c.answer === "not_coming_back") return { why: "not_coming_back", label: "Not coming back" };
  if (c.next?.gradeId !== to.gradeId) return other(c.next);
  if (c.waits) return { why: "waits", label: "Answered, not approved yet" };
  return c.answer ? { why: "rejected", label: "Form rejected" } : { why: "not_answered", label: "Not answered yet" };
}

/** The window's lines: how many children there are for each reason, those who move first even when there is none. */
export function countMoves(children: readonly MovingChild[], to: { gradeId: string; grade: string }) {
  const found = children.map((c) => moveOf(c, to));
  const lines = new Map<string, { why: Why; label: string; count: number }>([
    ["moves", { why: "moves", label: `Approved for ${formatGrade(to.grade)}: they move now`, count: 0 }],
  ]);
  for (const f of found) {
    const key = f.why === "moves" ? "moves" : f.label;
    const line = lines.get(key);
    if (line) line.count++;
    else lines.set(key, { ...f, count: 1 });
  }
  return [...lines.values()].sort((a, b) => WHY.indexOf(a.why) - WHY.indexOf(b.why) || a.label.localeCompare(b.label));
}

/**
 * Y7's From, of one class's children who were at Raiz the year before: "Grade 1 A, and 1 who stays", the class most of
 * them come from first; null when none was.
 */
export function cameFrom(children: readonly { grade: string; division: string | null; stays: boolean }[]) {
  const classes = new Map<string, number>();
  for (const c of children)
    if (!c.stays) {
      const name = formatClass(c.grade, c.division);
      classes.set(name, (classes.get(name) ?? 0) + 1);
    }
  const names = [...classes].sort(([a, n], [b, m]) => m - n || a.localeCompare(b)).map(([name]) => name);
  const stay = children.filter((c) => c.stays).length;
  const stayers = stay && `${stay} who ${stay === 1 ? "stays" : "stay"}`;
  return [names.join(", "), stayers].filter(Boolean).join(", and ") || null;
}
