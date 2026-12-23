// The circulars a family reads (P2, P8), and which of them are new to it.
import { and, eq, inArray } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { familyCircularRead } from "@/lib/db/schema";
import { circularsOfEnrolment } from "@/lib/db/teachers/circulars";
import { andList, firstName } from "@/lib/families/labels";
import { familyScope } from "./children";

/**
 * The parents' circulars for the years the children are at school in, the newest first, each once with the children it
 * is for. One who has left gets no new one, and their old ones are not listed.
 */
export async function familyCirculars(family: { familyId: string }, day = today()) {
  const live = (await familyScope(family, day)).filter((y) => y.live);
  const lists = await Promise.all(live.map((y) => circularsOfEnrolment(y.enrolmentId)));
  const found = new Map<string, { c: (typeof lists)[number][number]; children: Map<string, string> }>();
  lists.forEach((list, i) => {
    for (const c of list) {
      const one = found.get(c.id) ?? { c, children: new Map<string, string>() };
      found.set(c.id, one);
      one.children.set(live[i]!.studentId, firstName(live[i]!.name));
    }
  });
  if (!found.size) return [];
  const read = await db()
    .select({ id: familyCircularRead.circularId })
    .from(familyCircularRead)
    .where(
      and(eq(familyCircularRead.familyId, family.familyId), inArray(familyCircularRead.circularId, [...found.keys()])),
    );
  const opened = new Set(read.map((r) => r.id));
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
