// The circulars a family reads (P2, P8), and which of them are new to it.
import { and, eq, inArray } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { familyCircularRead } from "@/lib/db/schema";
import { circularsOfEnrolment } from "@/lib/db/teachers/circulars";
import { andList, firstName } from "@/lib/families/labels";
import { cardsOf, familyScope, type FamilyYear } from "./children";

/**
 * The years whose circulars the family reads: those a child is at school in, and for a child who has left (a "Left on"
 * card) the year they left, which holds what was posted up to that day (P10). A closed login has neither.
 */
function circularYears(years: FamilyYear[], day: string) {
  const left = cardsOf(years, day).flatMap((card) => {
    if (card.live) return [];
    const own = years.filter((y) => y.studentId === card.studentId && y.institutionId === card.institutionId);
    const leftOn = own
      .map((y) => y.endedOn!)
      .sort()
      .at(-1);
    return own.filter((y) => y.endedOn === leftOn);
  });
  return [...years.filter((y) => y.live), ...left];
}

/**
 * The parents' circulars of those years, the newest first, each once with the children it is for. One who has left
 * gets no new one (`circularsOfEnrolment`).
 */
export async function familyCirculars(family: { familyId: string }, day = today()) {
  const read = circularYears(await familyScope(family, day), day);
  const lists = await Promise.all(read.map((y) => circularsOfEnrolment(y.enrolmentId)));
  const found = new Map<string, { c: (typeof lists)[number][number]; children: Map<string, string> }>();
  lists.forEach((list, i) => {
    for (const c of list) {
      const one = found.get(c.id) ?? { c, children: new Map<string, string>() };
      found.set(c.id, one);
      one.children.set(read[i]!.studentId, firstName(read[i]!.name));
    }
  });
  if (!found.size) return [];
  const marks = await db()
    .select({ id: familyCircularRead.circularId })
    .from(familyCircularRead)
    .where(
      and(eq(familyCircularRead.familyId, family.familyId), inArray(familyCircularRead.circularId, [...found.keys()])),
    );
  const opened = new Set(marks.map((r) => r.id));
  return [...found.values()]
    .sort((a, b) => b.c.postedAt.getTime() - a.c.postedAt.getTime() || b.c.id.localeCompare(a.c.id))
    .map(({ c, children }) => ({
      id: c.id,
      title: c.title,
      text: c.text,
      sender: c.sender,
      fileName: c.fileName,
      link: c.link,
      postedAt: c.postedAt,
      postedOn: today(c.postedAt),
      studentIds: [...children.keys()],
      for: andList([...children.values()].sort((a, b) => a.localeCompare(b))),
      fresh: !opened.has(c.id),
    }));
}
export type FamilyCircular = Awaited<ReturnType<typeof familyCirculars>>[number];
