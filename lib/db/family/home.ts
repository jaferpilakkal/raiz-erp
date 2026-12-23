// The parent's Home (P2, P10): what needs the parent first, then a card for each child, then the latest circulars.
import { and, eq, gte, isNull, lte, ne, or } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { termsLabel } from "@/lib/db/payments";
import { leaveRequest } from "@/lib/db/schema";
import { absencesOf } from "@/lib/db/teachers/absences";
import { circularsOfEnrolment } from "@/lib/db/teachers/circulars";
import { classTeachers } from "@/lib/db/teachers/class";
import { andList, firstName } from "@/lib/families/labels";
import { formatClock, formatYear } from "@/lib/format";
import { cardsOf, familyScope, type FamilyYear } from "./children";
import { familyOwed } from "./fees";

/** "Good morning" by the clock in Dubai. */
export function greeting(at: Date) {
  const hour = Number(formatClock(at).slice(0, 2));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

const lastDayOfMonth = (day: string) =>
  new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).toISOString().slice(0, 10);

/**
 * What a child who left owes for these years, and for which terms: "Term 2", or with more than one year
 * "Term 3 of 2026–2027, Term 1 of 2027–2028". Null when nothing is owed.
 */
export function leftOwed(own: FamilyYear[], owed: Awaited<ReturnType<typeof familyOwed>>) {
  const due = own.filter((y) => !y.live && y.balance > 0);
  if (!due.length) return null;
  const amount = due.reduce((sum, y) => sum + y.balance, 0);
  const what = due.map((y) => {
    const terms = termsLabel(owed.get(y.enrolmentId)!.terms);
    return due.length > 1 ? `${terms} of ${formatYear(y.yearLabel)}` : terms;
  });
  return { amount, what: what.reverse().join(", ") };
}

/** Recorded away today with no leave asked: a request for the day, however answered, unless it was taken back. */
async function awayUnasked(y: FamilyYear, day: string) {
  const { rows } = await absencesOf(y.enrolmentId, y.institutionId, day);
  if (!rows.some((a) => a.day === day && !a.approved)) return false;
  const [asked] = await db()
    .select({ id: leaveRequest.id })
    .from(leaveRequest)
    .where(
      and(
        eq(leaveRequest.enrolmentId, y.enrolmentId),
        lte(leaveRequest.fromDate, day),
        gte(leaveRequest.toDate, day),
        or(isNull(leaveRequest.outcome), ne(leaveRequest.outcome, "taken_back")),
      ),
    )
    .limit(1);
  return !asked;
}

/** The newest three of the parents' circulars for the years the children are at school in, each once. */
async function latestCirculars(years: FamilyYear[]) {
  const live = years.filter((y) => y.live);
  const lists = await Promise.all(live.map((y) => circularsOfEnrolment(y.enrolmentId)));
  const found = new Map<string, { c: (typeof lists)[number][number]; names: Set<string> }>();
  lists.forEach((list, i) => {
    for (const c of list) {
      const one = found.get(c.id) ?? { c, names: new Set<string>() };
      found.set(c.id, one);
      one.names.add(firstName(live[i]!.name));
    }
  });
  return [...found.values()]
    .sort((a, b) => b.c.postedAt.getTime() - a.c.postedAt.getTime() || b.c.id.localeCompare(a.c.id))
    .slice(0, 3)
    .map(({ c, names }) => ({
      id: c.id,
      title: c.title,
      sender: c.sender,
      fileName: c.fileName,
      for: andList([...names].sort((a, b) => a.localeCompare(b))),
    }));
}

export async function familyHome(family: { familyId: string; name: string | null }, day = today(), now = new Date()) {
  const years = await familyScope(family, day);
  const shown = cardsOf(years, day);
  const owed = await familyOwed(years, day);
  const cards = await Promise.all(
    shown.map(async (y) => {
      const left = !y.live;
      const own = years.filter((o) => o.studentId === y.studentId && o.institutionId === y.institutionId);
      const teachers = !left && y.divisionId ? await classTeachers(y.divisionId, day) : null;
      return {
        year: y,
        leftOn: left ? y.endedOn : null,
        teachers,
        owed: left ? leftOwed(own, owed) : null,
        away: y.status === "enrolled" && (await awayUnasked(y, day)),
      };
    }),
  );
  const toPay = [...owed.values()].reduce((sum, o) => sum + o.toMonth, 0);
  return {
    greeting: family.name ? `${greeting(now)}, ${firstName(family.name)}` : greeting(now),
    toPay: toPay > 0 ? { amount: toPay, by: lastDayOfMonth(day) } : null,
    cards,
    circulars: await latestCirculars(years),
  };
}
