// Who has a class on a day (stage 2, decision 2 and gaps 5 and 6). Worked out, never stored. Pure. Days are "2027-10-25".

export type TeacherLeave = {
  id: string;
  from: string;
  to: string;
  half: boolean;
  longLeave: boolean;
  removed?: boolean;
};

export type ClassTeacher = {
  personId: string;
  /** Holds the Teacher role at the division's institution on the day asked about, and has not left. */
  holdsRole: boolean;
  leaves: readonly TeacherLeave[];
};

export type ClassInput = {
  /** The first and last day of the division's school year. */
  year: { from: string; to: string };
  classTeacher: ClassTeacher | null;
  /** The division's live acting places, each for one leave of the class teacher. */
  acting: readonly { leaveId: string; teacher: ClassTeacher }[];
};

export type ClassOn = {
  /** The day is inside the class's school year. Outside it the class has no pages and nobody covers it. */
  open: boolean;
  /** The person who has the class, or nobody. */
  teacher: string | null;
  /** `teacher` is the acting class teacher. */
  acting: boolean;
  /** The coordinator has it too: nobody has it, or whoever has it is away for the full day. */
  coordinator: boolean;
  /** The class teacher's long leave covers the day and nobody acts: "Name an acting teacher". */
  needsActing: boolean;
};

const covering = (leaves: readonly TeacherLeave[], day: string) =>
  leaves.filter((l) => !l.removed && l.from <= day && day <= l.to);

export function classOn({ year, classTeacher, acting }: ClassInput, day: string): ClassOn {
  const nobody = { open: true, teacher: null, acting: false, coordinator: true, needsActing: false };
  if (day < year.from || day > year.to) return { ...nobody, open: false, coordinator: false };
  if (!classTeacher?.holdsRole) return nobody;

  const long = covering(classTeacher.leaves, day).filter((l) => l.longLeave);
  const place = long.length ? acting.find((a) => long.some((l) => l.id === a.leaveId)) : undefined;
  const has = long.length ? place?.teacher : classTeacher;
  if (!has?.holdsRole) return { ...nobody, needsActing: true };

  return {
    open: true,
    teacher: has.personId,
    acting: has !== classTeacher,
    coordinator: covering(has.leaves, day).some((l) => !l.half),
    needsActing: false,
  };
}

export type TeacherStatus = "Active" | "On long leave" | "Away today";

/** A teacher's status on a day, from their leave (T2, T3). */
export function teacherStatus(leaves: readonly TeacherLeave[], day: string): TeacherStatus {
  const today = covering(leaves, day);
  if (today.some((l) => l.longLeave)) return "On long leave";
  return today.length ? "Away today" : "Active";
}

/**
 * The class whose acting teacher a long leave asks for (T4): the first of the person's classes whose school year the
 * leave touches. None for a leave that is over.
 */
export function actingClass<C extends { from: string; to: string }>(
  classes: readonly C[],
  leave: { from: string; to: string },
  today: string,
): C | undefined {
  if (leave.to < today) return undefined;
  return classes.find((c) => c.to >= today && leave.from <= c.to && leave.to >= c.from);
}
