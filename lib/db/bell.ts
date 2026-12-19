// The bell (remaining-portals §1.6): what waits for somebody, and what happened to them, worked out from the records.
// Nothing is stored but how far each person has read. Every portal adds its items here.
import { and, eq, gt, isNotNull } from "drizzle-orm";
import { may, type AuthUser } from "@/lib/authz";
import { visibleInstitutions } from "@/lib/auth/profile";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { appraisalsOf, appraisalsToFill } from "@/lib/db/hr/appraisals";
import { needsOf } from "@/lib/db/hr/needs";
import { advancesToPay } from "@/lib/db/hr/salaries";
import { itsPerson } from "@/lib/db/hr/staff";
import {
  bellRead,
  salaryAdvance,
  salaryLine,
  salaryPaid,
  staffEmployment,
  staffMember,
  staffWarning,
} from "@/lib/db/schema";
import { formatDate, formatFils, formatMonth } from "@/lib/format";
import { asked, periodText } from "@/lib/hr/appraisal";

/** `at` is when it came up; `fresh` until its reader has opened it or something newer. */
export type BellItem = { key: string; at: Date; text: string; href: string; fresh: boolean };
type Item = Omit<BellItem, "fresh">;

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

/** HR's: the same lines as its dashboard, and each advance the accountant has paid out. */
async function ofHr(institutionId: string, since: Date, day: string): Promise<Item[]> {
  const [needs, paidOut] = await Promise.all([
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
  ]);
  return [
    ...needs.map(({ key, at, tag, text, href }) => ({ key, at, text: `${tag}: ${text}`, href })),
    ...paidOut.map((a) => ({
      key: `paid-out:${a.id}`,
      at: a.at!,
      text: `The advance of ${formatFils(a.fils)} to ${a.name} is paid out`,
      href: `/hr/advances?institution=${institutionId}`,
    })),
  ];
}

const toPayOut = async (institutionId: string): Promise<Item[]> =>
  (await advancesToPay(db(), institutionId)).map((a) => ({
    key: `advance:${a.id}`,
    at: a.addedAt,
    text: `Salary advance to pay out: ${a.who}, ${formatFils(a.fils)}`,
    href: `/accounts/owed?${new URLSearchParams({ institution: institutionId, pay: a.id })}`,
  }));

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
  const at = async (action: "hr.manage" | "accounts.use") =>
    may(user, action) ? (await visibleInstitutions(user, action)).map((i) => i.id) : [];
  const [hr, books, [read]] = await Promise.all([
    at("hr.manage"),
    at("accounts.use"),
    db().select({ to: bellRead.readTo }).from(bellRead).where(eq(bellRead.userId, user.id)),
  ]);
  const items = await Promise.all([
    user.employmentId ? own(user.employmentId, since) : [],
    may(user, "appraisal.fill") ? toFillIn(user) : [],
    ...hr.map((id) => ofHr(id, since, today())),
    ...books.map(toPayOut),
  ]);
  return items
    .flat()
    .sort((a, b) => b.at.getTime() - a.at.getTime() || a.key.localeCompare(b.key))
    .slice(0, SHOWN)
    .map((i) => ({ ...i, fresh: !read || i.at > read.to }));
}
