// What a family's login may see (stage 4, gap 5): the one check every parent page, document, file and action asks
// first, with the family taken from the session. Worked out on read, so nothing has to be closed or opened by hand.
import { asc, desc, eq } from "drizzle-orm";
import { cache } from "react";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { leftBalances } from "@/lib/db/collection";
import { academicYear, division, enrolment, grade, institution, student } from "@/lib/db/schema";
import { firstName } from "@/lib/families/labels";
import { lastLeft, yearOn } from "@/lib/years";

type Status = (typeof enrolment.$inferSelect)["status"];

/** A year that has not ended by its status. */
export const isOpen = (y: { status: Status }) => y.status === "approved" || y.status === "enrolled";

/** At school on `day`: open, or ended from a day still to come (a withdrawal dated ahead follows the day). */
export const isLive = (y: { status: Status; endedOn: string | null }, day: string) =>
  isOpen(y) || (y.endedOn !== null && y.endedOn >= day);

/** What keeps a child with the family: a year they are at school in, or money owed either way. */
export const keeps = (
  y: { enrolmentId: string; status: Status; endedOn: string | null },
  balances: Map<string, number>,
  day: string,
) => isLive(y, day) || !!balances.get(y.enrolmentId);

/** Every year of the children the family's login shows on `day`, the newest first. None: the login is closed. */
export async function familyYears(familyId: string, day = today()) {
  const rows = await db()
    .select({
      enrolmentId: enrolment.id,
      studentId: student.id,
      name: student.fullName,
      admissionNo: student.admissionNo,
      hasPhoto: student.photoPath,
      institutionId: enrolment.institutionId,
      institutionName: institution.name,
      tone: institution.tone,
      status: enrolment.status,
      statusDate: enrolment.statusEffectiveDate,
      startDate: academicYear.startDate,
      endDate: academicYear.endDate,
      yearLabel: academicYear.label,
      gradeName: grade.name,
      divisionId: enrolment.divisionId,
      divisionName: division.name,
      areaId: enrolment.areaId,
      transport: enrolment.transportOptIn,
      transportUntil: enrolment.transportUntil,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .where(eq(student.familyId, familyId))
    .orderBy(desc(academicYear.startDate), asc(student.fullName), asc(enrolment.id));
  const years = rows.map(({ statusDate, hasPhoto, ...r }) => ({
    ...r,
    hasPhoto: hasPhoto !== null,
    // an open year keeps the date of a return, which ends nothing
    endedOn: isOpen(r) ? null : statusDate,
  }));
  const balances = await leftBalances(years.filter((y) => !isOpen(y)).map((y) => y.enrolmentId));
  const shown = new Set(years.filter((y) => keeps(y, balances, day)).map((y) => y.studentId));
  // next year's class of a child at school this year shows from its first day (stage 5, Y7)
  const tooEarly = (y: (typeof years)[number]) =>
    y.startDate > day && years.some((o) => o.studentId === y.studentId && o.startDate < y.startDate && isLive(o, day));
  return years
    .filter((y) => shown.has(y.studentId))
    .map((y) => ({
      ...y,
      ...(tooEarly(y) && { divisionId: null, divisionName: null }),
      live: isLive(y, day),
      balance: balances.get(y.enrolmentId) ?? 0,
    }));
}
export type FamilyYear = Awaited<ReturnType<typeof familyYears>>[number];

const yearsOfRequest = cache(familyYears);

/** `familyYears` of the signed-in family, read once for a request. */
export const familyScope = (family: { familyId: string }, day = today()) => yearsOfRequest(family.familyId, day);

/** Whether the family may open this kind of document of the year: the cards name the class, so they show with it. */
export const opensDocument = (y: Pick<FamilyYear, "divisionId">, kind: string) =>
  (kind !== "id_card" && kind !== "ot_card") || y.divisionId !== null;

/** One of them; null for another family's year, an unknown id and a malformed one alike. */
export const familyYear = async (family: { familyId: string }, enrolmentId: string, day = today()) =>
  (await familyScope(family, day)).find((y) => y.enrolmentId === enrolmentId) ?? null;

/**
 * Home's cards, one for each child at each institution: the year they are at school in there (today's, else the next),
 * or, with none left and money open, the last one ("Left on").
 */
export function cardsOf(years: FamilyYear[], day: string) {
  return [...Map.groupBy(years, (y) => `${y.studentId} ${y.institutionId}`).values()]
    .flatMap((own) => {
      const live = own.filter((y) => y.live);
      if (live.length) return [yearOn(live, day)!];
      return own.some((y) => y.balance) ? [lastLeft(own)] : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.institutionName.localeCompare(b.institutionName));
}

/**
 * The tabs of Leave and Transport: one for each card of a child at school (nothing can be asked once they have left).
 * `asked` is any live year of the family's; null when it is not one. `card` is null with no child at school.
 */
export async function familyTabs(family: { familyId: string }, asked: string | undefined, day = today()) {
  const years = await familyScope(family, day);
  const shown = cardsOf(years, day);
  const cards = shown.filter((c) => c.live);
  const year = asked === undefined ? cards[0] : years.find((y) => y.enrolmentId === asked && y.live);
  if (asked !== undefined && !year) return null;
  const card = cards.find((c) => c.studentId === year?.studentId && c.institutionId === year.institutionId) ?? null;
  // a child at both institutions has two tabs, told apart by the institution
  const twice = (name: string) => cards.filter((c) => firstName(c.name) === name).length > 1;
  return {
    card,
    /** Each child the login shows once, at whichever institutions: one who has left still has circulars to pick. */
    children: [...new Map(shown.map((c) => [c.studentId, { studentId: c.studentId, name: c.name }])).values()],
    tabs: cards.map((c) => {
      const short = firstName(c.name);
      const at = twice(short) ? `, ${c.institutionName}` : "";
      // `enrolled`: at school with a class, as `askLeave` asks
      const enrolled = c.status === "enrolled";
      return { enrolmentId: c.enrolmentId, label: `${short}${at}`, name: `${c.name}${at}`, enrolled };
    }),
  };
}
export type ChildTab = NonNullable<Awaited<ReturnType<typeof familyTabs>>>["tabs"][number];
