// The parent's Home (P2, P10): what needs the parent first, then a card for each child, then the latest circulars.
import { and, eq, gte, isNull, lte, ne, or } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { termsLabel } from "@/lib/db/payments";
import { leaveRequest } from "@/lib/db/schema";
import { absencesOf } from "@/lib/db/teachers/absences";
import { classTeachers } from "@/lib/db/teachers/class";
import { familyQuestions } from "@/lib/db/reregistration";
import { firstName } from "@/lib/families/labels";
import { formatClock, formatYear } from "@/lib/format";
import { cardsOf, familyScope, type FamilyYear } from "./children";
import { familyOwed } from "./fees";
import { familyCirculars } from "./reads";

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

/**
 * Today's absence with no leave asked, else null: a request for the day, however answered, counts unless it was taken
 * back.
 */
export async function awayUnasked(y: FamilyYear, day: string) {
  const { rows } = await absencesOf(y.enrolmentId, y.institutionId, day);
  const absence = rows.find((a) => a.day === day && !a.approved);
  if (!absence) return null;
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
  return asked ? null : absence;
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
        away: !left && !!(await awayUnasked(y, day)),
      };
    }),
  );
  const toPay = [...owed.values()].reduce((sum, o) => sum + o.toMonth, 0);
  // next year's question, for the children this login shows
  const questions = (await familyQuestions(family.familyId, day)).flatMap((q) => {
    const year = years.find((y) => y.enrolmentId === q.enrolmentId);
    return year ? [{ ...q, year }] : [];
  });
  return {
    questions,
    greeting: family.name ? `${greeting(now)}, ${firstName(family.name)}` : greeting(now),
    toPay: toPay > 0 ? { amount: toPay, by: lastDayOfMonth(day) } : null,
    cards,
    circulars: (await familyCirculars(family, day)).slice(0, 3),
  };
}
