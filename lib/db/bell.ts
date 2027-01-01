// The bell (remaining-portals §1.6): what waits for somebody, and what happened to them, worked out from the records.
// Nothing is stored but how far each person has read. Every portal adds its items here.
import { and, eq, gt, isNotNull, isNull } from "drizzle-orm";
import { may, type Action, type AuthUser } from "@/lib/authz";
import { visibleInstitutions } from "@/lib/auth/profile";
import { salaryToPay } from "@/lib/books/dashboard";
import { differencesText } from "@/lib/books/day";
import { today } from "@/lib/db/applications";
import { waitingCounts } from "@/lib/db/books/day";
import { waitingChanges } from "@/lib/db/families";
import { db } from "@/lib/db/client";
import { appraisalsOf, appraisalsToFill } from "@/lib/db/hr/appraisals";
import { needsOf } from "@/lib/db/hr/needs";
import { advancesToPay, salariesToPay } from "@/lib/db/hr/salaries";
import { itsPerson } from "@/lib/db/hr/staff";
import { ABOUT } from "@/lib/families/labels";
import { myCirculars } from "@/lib/db/teachers/circulars";
import { matchWaiting } from "@/lib/db/online";
import { myClasses } from "@/lib/db/teachers/classes";
import { officeNeeds, waitingRequests } from "@/lib/db/teachers/needs";
import { transportOpen } from "@/lib/db/transport/needs";
import {
  bellRead,
  salaryAdvance,
  salaryLine,
  salaryPaid,
  salaryRun,
  staffEmployment,
  staffMember,
  staffWarning,
  teacherRemark,
} from "@/lib/db/schema";
import { formatDate, formatFils, formatMonth, formatPaid } from "@/lib/format";
import { asked, periodText } from "@/lib/hr/appraisal";
import type { Need } from "@/lib/hr/needs";
import { later, teacherNeeds } from "@/lib/teachers/needs";

/** `at` is when it came up; `fresh` until its reader has opened it or something newer; a circular, wherever it is opened. */
export type BellItem = { key: string; at: Date; text: string; href: string; fresh: boolean };
type Item = Omit<BellItem, "fresh"> & { opened?: boolean };

const SHOWN = 30;
/** What happened leaves the list after this long; what waits stays until it is done. */
const KEPT = 60 * 86_400_000;

/** A person's own salary slips, finished appraisals and warnings, as they came (§3.13). */
async function own(employmentId: string, since: Date): Promise<Item[]> {
  const [slips, appraisals, warnings] = await Promise.all([
    db()
      .select({ id: salaryLine.id, month: salaryLine.month, at: salaryPaid.paidAt })
      .from(salaryLine)
      .innerJoin(salaryPaid, eq(salaryPaid.runId, salaryLine.runId))
      .where(and(eq(salaryLine.employmentId, employmentId), gt(salaryPaid.paidAt, since))),
    appraisalsOf(employmentId),
    db()
      .select({ id: staffWarning.id, on: staffWarning.givenOn, at: staffWarning.addedAt, gone: staffWarning.removedAt })
      .from(staffWarning)
      .where(and(eq(staffWarning.employmentId, employmentId), gt(staffWarning.addedAt, since))),
  ]);
  return [
    ...slips.map((s) => ({ key: `slip:${s.id}`, at: s.at, text: `Your salary slip of ${formatMonth(s.month)}` })),
    ...appraisals
      .filter((a) => a.state === "finished" && a.movedAt > since)
      .map((a) => ({ key: `appraisal:${a.id}`, at: a.movedAt, text: `Your appraisal, ${periodText(a.from, a.to)}` })),
    ...warnings
      .filter((w) => !w.gone)
      .map((w) => ({ key: `warning:${w.id}`, at: w.at, text: `A warning of ${formatDate(w.on)}` })),
  ].map((i) => ({ ...i, href: "/my" }));
}

const asItem = ({ key, at, tag, text, href }: Need): Item => ({ key, at, text: `${tag}: ${text}`, href });

/**
 * The coordinator's: the lines of their dashboard about classes. Appraisals come through `toFillIn`, and the requests of
 * a class they teach themselves through `ofTeacher`.
 */
async function ofAcademics(user: AuthUser, institutionId: string, day: string) {
  const [{ classes, toName }, own] = await Promise.all([officeNeeds(institutionId, day), myClasses(user, day)]);
  const mine = new Set(own.map((c) => `answer:${c.id}`));
  return teacherNeeds(institutionId, classes, toName)
    .filter((n) => !mine.has(n.key))
    .map(asItem);
}

/**
 * A teacher's: the requests waiting in the classes they have today, the teachers' circulars where they teach and the
 * remarks about them. A login without the Teacher role costs no query.
 */
async function ofTeacher(user: AuthUser & { employmentId: string | null }, since: Date, day: string): Promise<Item[]> {
  if (!user.grants.some((g) => g.role === "teacher")) return [];
  const [classes, circulars, remarks] = await Promise.all([
    myClasses(user, day),
    myCirculars(user, since),
    db()
      .select({ id: teacherRemark.id, kind: teacherRemark.kind, at: teacherRemark.addedAt })
      .from(teacherRemark)
      .innerJoin(staffMember, eq(staffMember.id, teacherRemark.staffId))
      .where(and(eq(staffMember.userId, user.id), isNull(teacherRemark.removedAt), gt(teacherRemark.addedAt, since))),
  ]);
  const requests = await waitingRequests(
    classes.map((c) => c.id),
    day,
  );
  return [
    ...requests.map((r) => ({
      key: `request:${r.id}`,
      at: r.since ? later(r.askedAt, r.since) : r.askedAt, // new to whoever has just got the class
      text: `Leave request of ${r.name}, ${classes.find((c) => c.id === r.divisionId)!.label}`,
      href: "/leave-requests",
    })),
    ...(circulars?.rows ?? []).map((c) => ({
      key: `circular:${c.id}`,
      at: c.postedAt,
      text: `Circular: ${c.title}`,
      href: `/my?circular=${c.id}`,
      opened: !c.fresh,
    })),
    // never who wrote it, or what; My page shows them once HR has the staff record
    ...(user.employmentId ? remarks : []).map((r) => ({
      key: `remark:${r.id}`,
      at: r.at,
      text: r.kind === "appreciation" ? "An appreciation about you" : "A remark about you",
      href: "/my",
    })),
  ];
}

/** Online payments nobody could place, until somebody has decided each (P12). */
async function toMatch(institutionId: string): Promise<Item[]> {
  return (await matchWaiting(institutionId)).map((p) => ({
    key: `match:${p.id}`,
    at: p.paidAt!,
    text: `Online payment of ${formatPaid(p.paidFils!, p.currency)} to match`,
    href: `/fee-collection/payments?tab=match&decide=${p.id}`,
  }));
}

/** HR's: the same lines as its dashboard, and each advance and salary the accountant has paid. */
async function ofHr(institutionId: string, since: Date, day: string): Promise<Item[]> {
  const [needs, paidOut, salaries] = await Promise.all([
    needsOf(institutionId, day),
    db()
      .select({ id: salaryAdvance.id, name: staffMember.fullName, fils: salaryAdvance.fils, at: salaryAdvance.paidAt })
      .from(salaryAdvance)
      .innerJoin(staffEmployment, eq(staffEmployment.id, salaryAdvance.employmentId))
      .innerJoin(staffMember, itsPerson)
      .where(
        and(
          eq(salaryAdvance.institutionId, institutionId),
          isNotNull(salaryAdvance.paidAt),
          gt(salaryAdvance.paidAt, since),
        ),
      ),
    db()
      .selectDistinctOn([salaryRun.id], {
        id: salaryRun.id,
        kind: salaryRun.kind,
        month: salaryRun.month,
        employmentId: staffEmployment.id,
        name: staffMember.fullName,
        at: salaryPaid.paidAt,
      })
      .from(salaryPaid)
      .innerJoin(salaryRun, eq(salaryRun.id, salaryPaid.runId))
      .innerJoin(salaryLine, eq(salaryLine.runId, salaryRun.id))
      .innerJoin(staffEmployment, eq(staffEmployment.id, salaryLine.employmentId))
      .innerJoin(staffMember, itsPerson)
      .where(and(eq(salaryPaid.institutionId, institutionId), gt(salaryPaid.paidAt, since))),
  ]);
  return [
    ...needs.map(asItem),
    ...paidOut.map((a) => ({
      key: `paid-out:${a.id}`,
      at: a.at!,
      text: `The advance of ${formatFils(a.fils)} to ${a.name} is paid out`,
      href: `/hr/advances?institution=${institutionId}`,
    })),
    ...salaries.map(
      (s) =>
      s.kind === "last"
        ? { key: `salary-paid:${s.id}`, at: s.at, text: `The last salary of ${s.name} is paid`, href: `/hr/staff/${s.employmentId}/last-salary` } // prettier-ignore
        : { key: `salary-paid:${s.id}`, at: s.at, text: `The salaries of ${formatMonth(s.month)} are paid`, href: `/hr/salaries?${new URLSearchParams({ institution: institutionId, month: s.month.slice(0, 7) })}` }, // prettier-ignore
    ),
  ];
}

/** The transport coordinator's: the same lines as the dashboard of Transportation. */
const ofTransport = async (institutionId: string, day: string): Promise<Item[]> =>
  (await transportOpen(institutionId, day)).needs.map(({ key, at, title, note, href }) => ({
    key,
    at,
    text: note ? `${title}: ${note}` : title,
    href,
  }));

/** The office's: each change a family asked for that they may answer. A login without the right costs no query. */
const ofFamilies = async (user: AuthUser): Promise<Item[]> =>
  (await waitingChanges(user)).map((r) => ({
    key: `family:${r.id}`,
    at: r.askedAt,
    text: `${ABOUT[r.about]} change asked by ${r.contact ? `${r.contact}’s family` : "a family"}`,
    href: `/families?answer=${r.id}`,
  }));

/** The super admin's: each day counted with a cash difference, which nobody else closes (ADR-066). */
const toClose = async (institutionId: string): Promise<Item[]> =>
  (await waitingCounts(db(), institutionId)).map((c) => ({
    key: `count:${c.id}`,
    at: c.sentAt,
    text: `Cash difference to close: ${formatDate(c.day)}, ${differencesText(c.differences)}`,
    href: `/accounts/day-close?${new URLSearchParams({ institution: institutionId, day: c.day })}`,
  }));

/** The accountant's from HR: each advance to pay out and the salaries to pay. */
async function toPay(institutionId: string, day: string): Promise<Item[]> {
  const [advances, salaries] = await Promise.all([
    advancesToPay(db(), institutionId),
    salariesToPay(db(), institutionId, day),
  ]);
  const owed = (more: Record<string, string>) =>
    `/accounts/owed?${new URLSearchParams({ institution: institutionId, ...more })}`;
  return [
    ...advances.map((a) => ({
      key: `advance:${a.id}`,
      at: a.addedAt,
      text: `Salary advance to pay out: ${a.who}, ${formatFils(a.fils)}`,
      href: owed({ pay: a.id }),
    })),
    ...salaries.map((s) => {
      const { task, details } = salaryToPay(s);
      const text = `${task} to pay: ${details}`;
      return { key: `salary:${s.id}`, at: s.finalizedAt, text, href: owed({ salary: s.id }) };
    }),
  ];
}

const toFillIn = async (user: AuthUser): Promise<Item[]> =>
  (await appraisalsToFill())
    .filter((a) => asked(user, a))
    .map((a) => ({
      key: `fill:${a.id}:${a.movedAt.getTime()}`,
      at: a.movedAt,
      text: a.note ? `${a.name}'s appraisal came back to you` : `Fill in ${a.name}'s appraisal`,
      href: `/hr/appraisals/${a.id}`,
    }));

/** What the bell lists for somebody, the newest first. */
export async function bell(user: AuthUser & { employmentId: string | null }, now = new Date()): Promise<BellItem[]> {
  const since = new Date(now.getTime() - KEPT);
  const day = today();
  const at = async (action: Action) =>
    may(user, action) ? (await visibleInstitutions(user, action)).map((i) => i.id) : [];
  const [hr, books, closes, academics, transport, [read], collects, refunds] = await Promise.all([
    at("hr.manage"),
    at("accounts.use"),
    at("accounts.manage"),
    at("teachers.manage"),
    at("transport.manage"),
    db().select({ to: bellRead.readTo }).from(bellRead).where(eq(bellRead.userId, user.id)),
    at("fee.collect"),
    at("fee.refund"),
  ]);
  const items = await Promise.all([
    user.employmentId ? own(user.employmentId, since) : [],
    may(user, "appraisal.fill") ? toFillIn(user) : [],
    ofTeacher(user, since, day),
    ofFamilies(user),
    ...[...new Set([...collects, ...refunds])].map(toMatch),
    ...hr.map((id) => ofHr(id, since, day)),
    ...books.map((id) => toPay(id, day)),
    ...closes.map(toClose),
    ...academics.map((id) => ofAcademics(user, id, day)),
    ...transport.map((id) => ofTransport(id, day)),
  ]);
  return items
    .flat()
    .sort((a, b) => b.at.getTime() - a.at.getTime() || a.key.localeCompare(b.key))
    .slice(0, SHOWN)
    .map(({ opened, ...i }) => ({ ...i, fresh: !opened && (!read || i.at > read.to) }));
}
