// The dashboard's chart figures (PR 6, Q31 A): students by grade for the admissions roles, and for whoever reads fees the
// year's fees (collected, pending, not yet due), money by month and by method, pending by grade and who owes most.
// Whole dirhams throughout; every query takes its scope from the same helpers the lists use.
import { and, asc, count, eq, inArray, isNull, min, sql } from "drizzle-orm";
import { institutionsForAny, may, type Action, type AuthUser } from "@/lib/authz";
import { currentYear, DASHBOARD_ACTIONS, statusCounts, today as todayDate, where, type Filters } from "./applications";
import { collectionList, collectionScope, feeFigures } from "./collection";
import { db } from "./client";
import { PAYMENT_MODES, type PaymentMode } from "./payments";
import { pendingRefundRequests } from "./refund-requests";
import { academicYear, application, enrolment, grade, institution, payment, refund } from "./schema";

export const OWING_TOP = 10;

/** Students by grade for the admissions roles: enrolled students of the year per grade, with their institution. */
export async function gradeCounts(
  user: AuthUser,
  f: { yearId: string; institutionId?: string },
  actions: readonly Action[],
) {
  const ids = institutionsForAny(user, actions);
  if (ids !== null && !ids.length) return [];
  return db()
    .select({
      gradeId: grade.id,
      gradeName: grade.name,
      institutionId: institution.id,
      institutionName: institution.name,
      n: sql<number>`count(*)::int`,
    })
    .from(enrolment)
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .where(
      and(
        eq(enrolment.academicYearId, f.yearId),
        eq(enrolment.status, "enrolled"),
        ids === null ? undefined : inArray(enrolment.institutionId, ids),
        f.institutionId ? eq(enrolment.institutionId, f.institutionId) : undefined,
      ),
    )
    .groupBy(grade.id, grade.name, grade.sequence, institution.id, institution.name)
    .orderBy(asc(institution.name), asc(grade.sequence));
}

/** The twelve calendar months of the year from its start date (April to March), as "YYYY-MM" with a short name. */
function yearMonths(startDate: string) {
  const [y, m] = startDate.split("-").map(Number) as [number, number];
  return Array.from({ length: 12 }, (_, i) => {
    const month0 = (m - 1 + i) % 12;
    const year = y + Math.floor((m - 1 + i) / 12);
    const name = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][month0]!;
    return { key: `${year}-${String(month0 + 1).padStart(2, "0")}`, label: name };
  });
}

/**
 * The fee parts of the dashboard, null for someone who does not read fees. The year's fees are the enrolments' fee plans
 * term by term: per term, `collected` is what is paid up to the term's total, `pending` what is due and still unpaid and
 * `notYetDue` what is unpaid and not yet due, so the three always add up to the year's fees (money paid above a term's
 * total is not collected against a fee; it waits to be carried or refunded, and is `overpaid`). Pending is exactly the fee list's Pending tab.
 */
export async function feeDashboard(user: AuthUser, f: { yearId: string; institutionId?: string }, today: string) {
  const scope = collectionScope(user);
  if (!scope || !may(user, "fee.read")) return null;
  const list = await collectionList(user, { ...f, payment: "all" }, today);
  const [figures, requests, [year], gradeRows] = await Promise.all([
    feeFigures(user, f, today, list),
    pendingRefundRequests(user, f.institutionId),
    db().select({ start: academicYear.startDate }).from(academicYear).where(eq(academicYear.id, f.yearId)),
    db().select({ id: grade.id, sequence: grade.sequence }).from(grade),
  ]);
  let total = 0;
  let collected = 0;
  let pending = 0;
  let notYetDue = 0;
  let overpaid = 0;
  for (const r of list.rows)
    for (const t of r.terms) {
      total += t.total;
      collected += Math.min(t.paid, t.total);
      overpaid += Math.max(t.paid - t.total, 0);
      const owed = Math.max(t.total - t.paid, 0);
      if (t.due) pending += owed;
      else notYetDue += owed;
    }

  const instWhere = and(
    scope,
    eq(enrolment.academicYearId, f.yearId),
    f.institutionId ? eq(enrolment.institutionId, f.institutionId) : undefined,
  );
  const [paid, refunded] = await Promise.all([
    db()
      .select({
        month: sql<string>`to_char(${payment.receivedOn}, 'YYYY-MM')`,
        mode: payment.mode,
        amount: sql<number>`sum(${payment.amount})::int`,
      })
      .from(payment)
      .innerJoin(enrolment, eq(enrolment.id, payment.enrolmentId))
      .where(and(instWhere, isNull(payment.cancelledAt)))
      .groupBy(sql`1`, payment.mode),
    db()
      .select({
        month: sql<string>`to_char(${refund.refundedOn}, 'YYYY-MM')`,
        amount: sql<number>`sum(${refund.amount})::int`,
      })
      .from(refund)
      .innerJoin(enrolment, eq(enrolment.id, refund.enrolmentId))
      .where(instWhere)
      .groupBy(sql`1`),
  ]);
  const net = new Map<string, number>();
  for (const p of paid) net.set(p.month, (net.get(p.month) ?? 0) + p.amount);
  for (const r of refunded) net.set(r.month, (net.get(r.month) ?? 0) - r.amount);
  const months = yearMonths(year!.start);
  const first = months[0]!;
  const last = months[months.length - 1]!;
  const byMonth = months.map((m) => ({ label: m.label, amount: net.get(m.key) ?? 0 }));
  // money dated outside the year's twelve months (payments before April, the only ones the app takes today, since a
  // payment cannot be dated in the future) gets its own column, only when there is some, so the columns add up to the net
  let before = 0;
  let after = 0;
  for (const [key, amount] of net) {
    if (key < first.key) before += amount;
    else if (key > last.key) after += amount;
  }
  if (before !== 0) byMonth.unshift({ label: `Before ${first.label}`, amount: before });
  if (after !== 0) byMonth.push({ label: `After ${last.label}`, amount: after });
  const modeSum = new Map<PaymentMode, number>();
  for (const p of paid) modeSum.set(p.mode, (modeSum.get(p.mode) ?? 0) + p.amount);
  const byMode = PAYMENT_MODES.map((mode) => ({ mode, amount: modeSum.get(mode) ?? 0 })).filter((m) => m.amount > 0);

  const sequence = new Map(gradeRows.map((g) => [g.id, g.sequence]));
  const owing = list.rows.filter((r) => r.pending > 0);
  // a grade can belong to the programs of more than one institution, so a group is an institution and a grade together
  const grades = new Map<
    string,
    {
      gradeId: string;
      gradeName: string;
      institutionId: string;
      institutionName: string;
      amount: number;
      students: number;
    }
  >();
  for (const r of owing) {
    const key = `${r.institutionId}|${r.gradeId}`;
    const g = grades.get(key) ?? {
      gradeId: r.gradeId,
      institutionId: r.institutionId,
      gradeName: r.gradeName,
      institutionName: r.institutionName,
      amount: 0,
      students: 0,
    };
    g.amount += r.pending;
    g.students++;
    grades.set(key, g);
  }
  const pendingByGrade = [...grades.values()].sort(
    (a, b) => a.institutionName.localeCompare(b.institutionName) || sequence.get(a.gradeId)! - sequence.get(b.gradeId)!,
  );
  const topOwing = [...owing]
    .sort((a, b) => b.pending - a.pending || a.studentName.localeCompare(b.studentName))
    .slice(0, OWING_TOP)
    .map((r) => ({
      enrolmentId: r.id,
      studentName: r.studentName,
      admissionNo: r.admissionNo,
      gradeName: r.gradeName,
      institutionName: r.institutionName,
      pending: r.pending,
    }));
  return {
    year: { total, collected, pending, notYetDue, overpaid },
    pendingNow: figures!.pending,
    today: figures!.today,
    refundRequests: may(user, "fee.refund") ? requests : null,
    byMonth,
    byMode,
    pendingByGrade,
    topOwing,
  };
}

/**
 * The dashboard's figures (screen 2, redesigned in PR 6). Everything goes through the same scope as the lists, the
 * institution filter narrows it, and each person gets the parts of their role: admissions figures for roles that review
 * or allocate (`admissions`), fee figures for roles that read fees (`fees`, else null).
 */
export async function dashboardData(user: AuthUser, f: Pick<Filters, "institutionId"> = {}) {
  const year = await currentYear();
  if (!year) return null;
  const action = DASHBOARD_ACTIONS;
  const ids = institutionsForAny(user, action);
  const w = where(user, year.id, f, action);
  const scoped = { yearId: year.id, institutionId: f.institutionId };
  const parts = Promise.all([
    statusCounts(user, f, action),
    gradeCounts(user, scoped, action),
    feeDashboard(user, scoped, todayDate()),
  ]);
  const [oldest] = await db()
    .select({ at: min(application.submittedAt) })
    .from(application)
    .where(and(w, eq(application.status, "submitted")));
  const open = sql`${application.status} in ('submitted', 'needs_info', 'approved')`;
  const [intake] = await db()
    .select({
      newCount: count(sql`case when ${application.admissionType} = 'new' then 1 end`),
      rereg: count(sql`case when ${application.admissionType} = 're_registration' then 1 end`),
      siblingClaims: count(
        sql`case when ${application.siblingClaimed} and ${application.siblingVerdict} is null and ${application.status} in ('submitted', 'needs_info') then 1 end`,
      ),
      transport: count(sql`case when ${application.transportOptIn} then 1 end`),
    })
    .from(application)
    .where(and(w, sql`${application.status} <> 'rejected'`));
  const perInstitution = await db()
    .select({ id: institution.id, name: institution.name, n: count(application.id) })
    .from(institution)
    .leftJoin(application, and(eq(application.institutionId, institution.id), w, open))
    .where(
      and(
        institutionsForAny(user, action) === null
          ? undefined
          : inArray(institution.id, institutionsForAny(user, action) ?? []),
        f.institutionId ? eq(institution.id, f.institutionId) : undefined,
      ),
    )
    .groupBy(institution.id, institution.name)
    .orderBy(asc(institution.name));
  const [counts, grades, fees] = await parts;
  const oldestDays = oldest?.at ? Math.floor((Date.now() - oldest.at.getTime()) / 86_400_000) : null;
  return {
    year: year.label,
    yearId: year.id,
    counts,
    /** forms past approval (awaiting a division, enrolled, completed or withdrawn): all but the open and the rejected */
    pastApproval: counts.all - counts.submitted - counts.needs_info - counts.rejected,
    oldestDays,
    intake,
    perInstitution,
    /** the admissions parts are for roles that review or allocate; the grade chart is theirs too */
    admissions: ids === null || ids.length > 0,
    grades,
    /** the fee parts, for roles that read fees */
    fees,
  };
}
