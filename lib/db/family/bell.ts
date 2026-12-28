// The parent's bell (P9): what is new to a family, worked out from the records as `lib/db/bell.ts` does for staff, over
// the years of the family's scope. Nothing is stored but how far the family has read.
import { and, eq, gt, inArray } from "drizzle-orm";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import {
  emailSend,
  familyBellRead,
  familyRequest,
  leaveRequest,
  reRegistration,
  studentAbsence,
  transportRequest,
} from "@/lib/db/schema";
import { askedChildren } from "@/lib/db/reregistration";
import { reportCardsOf } from "@/lib/db/teachers/class-files";
import { studentRemarksOf } from "@/lib/db/teachers/student";
import { andList } from "@/lib/families/labels";
import { formatDate, MONTH_NAMES } from "@/lib/format";
import { cardsOf, familyScope, type FamilyYear } from "./children";
import { awayUnasked } from "./home";
import { familyCirculars } from "./reads";

/** `at` is when it came up; `fresh` until the family has opened it or something newer; a circular, wherever it is opened. */
export type FamilyBellItem = { key: string; at: Date; text: string; href: string; fresh: boolean };
type Item = Omit<FamilyBellItem, "fresh">;

const SHOWN = 30;
const KEPT = 60 * 86_400_000;

/** Today's absence nobody asked leave for. */
async function away(cards: FamilyYear[], day: string): Promise<Item[]> {
  const found = await Promise.all(
    cards
      .filter((y) => y.live)
      .map(async (y) => {
        const absence = await awayUnasked(y, day);
        if (!absence) return [];
        const [r] = await db()
          .select({ at: studentAbsence.recordedAt })
          .from(studentAbsence)
          .where(eq(studentAbsence.id, absence.id));
        const text = `${y.shortName} was recorded away today`;
        return [{ key: `away:${absence.id}`, at: r!.at, text, href: `/family/leave?child=${y.enrolmentId}` }];
      }),
  );
  return found.flat();
}

export async function familyBell(family: { familyId: string }, now = new Date()): Promise<FamilyBellItem[]> {
  const day = today(now);
  const since = new Date(now.getTime() - KEPT);
  const years = await familyScope(family, day);
  if (!years.length) return [];
  const cards = cardsOf(years, day);
  const ids = years.map((y) => y.enrolmentId);
  const yearOfId = new Map(years.map((y) => [y.enrolmentId, y]));
  /** A child's page of this institution: the card's year, else the newest. */
  const pageOf = (studentId: string, institutionId?: string) => {
    const own = (y: FamilyYear) => y.studentId === studentId && (!institutionId || y.institutionId === institutionId);
    const y = cards.find(own) ?? years.find(own);
    return y ? `/family/children/${y.enrolmentId}` : "/family";
  };
  // Leave and Transport show only a child at school: what was answered for one who has left is on their page
  const answerPage = (page: "leave" | "transport", y: FamilyYear) =>
    y.live ? `/family/${page}?child=${y.enrolmentId}` : pageOf(y.studentId, y.institutionId);

  // each child once at each institution: remarks are the child's there, whichever year
  const pairs = [...new Map(years.map((y) => [`${y.studentId} ${y.institutionId}`, y])).values()];
  const [absent, circulars, remarks, reports, leave, transport, changes, reminders, asked, [read]] = await Promise.all([
    away(cards, day),
    familyCirculars(family, day),
    Promise.all(
      pairs.map(async (y) =>
        (await studentRemarksOf(y.studentId, y.institutionId)).map((r) => ({
          key: `remark:${r.id}`,
          at: r.addedAt,
          // never what it says, nor who wrote it
          text: `New ${r.kind} for ${y.shortName}`,
          href: pageOf(y.studentId, y.institutionId),
        })),
      ),
    ),
    Promise.all(
      years.map(async (y) =>
        (await reportCardsOf(y.enrolmentId)).map((c) => ({
          key: `report:${c.id}`,
          at: c.uploadedAt,
          text: `Report card of ${y.shortName}, Term ${c.term}`,
          href: pageOf(y.studentId, y.institutionId),
        })),
      ),
    ),
    db()
      .select({
        id: leaveRequest.id,
        enrolmentId: leaveRequest.enrolmentId,
        outcome: leaveRequest.outcome,
        at: leaveRequest.answeredAt,
      })
      .from(leaveRequest)
      .where(
        and(
          inArray(leaveRequest.enrolmentId, ids),
          inArray(leaveRequest.outcome, ["approved", "rejected"]),
          gt(leaveRequest.answeredAt, since),
        ),
      ),
    db()
      .select({
        id: transportRequest.id,
        enrolmentId: transportRequest.enrolmentId,
        outcome: transportRequest.outcome,
        at: transportRequest.answeredAt,
      })
      .from(transportRequest)
      .where(
        and(
          inArray(transportRequest.enrolmentId, ids),
          inArray(transportRequest.outcome, ["accepted", "declined"]),
          gt(transportRequest.answeredAt, since),
        ),
      ),
    db()
      .select({
        id: familyRequest.id,
        studentId: familyRequest.studentId,
        outcome: familyRequest.outcome,
        at: familyRequest.answeredAt,
      })
      .from(familyRequest)
      .where(
        and(
          eq(familyRequest.familyId, family.familyId),
          inArray(familyRequest.outcome, ["answered", "declined"]),
          gt(familyRequest.answeredAt, since),
        ),
      ),
    // the 28th's reminder is on the bell once it has gone by mail (P9: "It rings the bell too")
    db()
      .select({ month: emailSend.month, at: emailSend.sentAt })
      .from(emailSend)
      .where(
        and(
          eq(emailSend.familyId, family.familyId),
          eq(emailSend.kind, "month_reminder"),
          eq(emailSend.status, "sent"),
          gt(emailSend.sentAt, since),
        ),
      ),
    askedChildren(inArray(reRegistration.enrolmentId, ids)),
    db().select({ to: familyBellRead.readTo }).from(familyBellRead).where(eq(familyBellRead.familyId, family.familyId)),
  ]);

  const items: Item[] = [
    ...absent,
    ...circulars.map((c) => ({
      key: `circular:${c.id}`,
      at: c.postedAt,
      text: `New circular: ${c.title}`,
      href: `/family/circulars/${c.id}`,
    })),
    ...remarks.flat(),
    ...reports.flat(),
    ...leave.map((r) => {
      const y = yearOfId.get(r.enrolmentId)!;
      return {
        key: `leave:${r.id}`,
        at: r.at!,
        text: `Your leave request for ${y.shortName} was ${r.outcome}`,
        href: answerPage("leave", y),
      };
    }),
    ...transport.map((r) => {
      const y = yearOfId.get(r.enrolmentId)!;
      return {
        key: `transport:${r.id}`,
        at: r.at!,
        text: `Your transport request for ${y.shortName} was ${r.outcome}`,
        href: answerPage("transport", y),
      };
    }),
    // what was asked is listed on a child's page: the child's own for health, any child's for contacts
    ...changes.map((r) => {
      // a child who has left lists no contacts request, so one at school if there is one
      const anyChild = cards.find((c) => c.live) ?? cards[0];
      const child = r.studentId ? years.find((y) => y.studentId === r.studentId) : anyChild;
      const about = r.studentId ? `health details${child ? ` of ${child.shortName}` : ""}` : "contact details";
      return {
        key: `change:${r.id}`,
        at: r.at!,
        text: `Your change of ${about} was ${r.outcome === "answered" ? "made" : "declined"}`,
        href: !child ? "/family" : r.studentId ? pageOf(r.studentId) : `/family/children/${child.enrolmentId}`,
      };
    }),
    // one a month, however many addresses it went to
    ...[...Map.groupBy(reminders, (r) => r.month!)].map(([month, sent]) => ({
      key: `reminder:${month}`,
      at: sent[0]!.at,
      text: `Reminder: fees to pay by the end of ${MONTH_NAMES[Number(month.slice(5, 7)) - 1]}`,
      href: "/family/fees",
    })),
  ];
  // the question of next year (Y1, Y3): one for the children asked on a day, however long ago and however much is newer,
  // until each has an answer or the last day has passed. The office's reminder rings it again (Y5)
  const questions: Item[] = [
    ...Map.groupBy(
      asked
        .filter((c) => !c.answer && !c.placed && c.closes! >= day)
        .map((c) => ({ ...c, at: c.remindedAt ?? c.askedAt! })),
      (c) => today(c.at),
    ),
  ].map(([on, children]) => ({
    key: `rereg:${on}`,
    at: children[0]!.at,
    text: `Next school year: please answer for ${andList(children.map((c) => yearOfId.get(c.enrolmentId)!.shortName))} by ${formatDate(children.map((c) => c.closes!).sort()[0]!)}`,
    href: "/family",
  }));
  const opened = new Set(circulars.filter((c) => !c.fresh).map((c) => `circular:${c.id}`));
  const newest = (a: Item, b: Item) => b.at.getTime() - a.at.getTime() || a.key.localeCompare(b.key);
  const recent = items.filter((i) => i.at > since).sort(newest);
  return [...recent.slice(0, SHOWN - questions.length), ...questions]
    .sort(newest)
    .map((i) => ({ ...i, fresh: (!read || i.at > read.to) && !opened.has(i.key) }));
}
