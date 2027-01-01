// Fee collection reads (Phase 2, M11): who may see whom, and the Students list with each term's state (plan M11 §Design).
import { yearBalance } from "@/lib/db/year-balance";
import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { feeInput, type PlanRow } from "@/lib/applications/fee-plan";
import { institutionsFor, may, type AuthUser } from "@/lib/authz";
import { computeFeePlan } from "@/lib/fees";
import { MODE, ONLINE_TAKER } from "@/lib/documents/receipt";
import { env } from "@/lib/env";
import { formatAed } from "@/lib/format";
import {
  isDue,
  joinTicks,
  monthFigures,
  monthOf,
  monthRuns,
  owedThroughMonth,
  termOf,
  termStart,
  termState,
  type Term,
  type TermState,
} from "@/lib/fees/terms";
import { db, type Db, type Tx } from "./client";
import { paymentsLog } from "./payments";
import { engineDiscount, feeYearColumns, keptYear, keptYearColumns, planLineColumns } from "./fee-plan";
import { activityLog } from "./review";
import { yearsBefore } from "./years";
import {
  academicYear,
  area,
  discount,
  division,
  document,
  enrolment,
  feeChangeNote,
  feePlan,
  feePlanLine,
  grade,
  guardian,
  institution,
  payment,
  refund,
  student,
  termEntry,
  userProfile,
} from "./schema";

/**
 * Which enrolments a user may see in fee collection (roles plan, decision 4): every enrolment from approval on,
 * withdrawn included, in the institutions where a grant of theirs holds `fee.read`; a Super Admin has no condition.
 * Null: no `fee.read` (or inactive), so nothing. One helper serves the list, the CSV and F2.
 */
export function collectionScope(user: AuthUser): SQL | null {
  if (!may(user, "fee.read")) return null;
  const ids = institutionsFor(user, "fee.read");
  return ids === null ? sql`true` : ids.length ? inArray(enrolment.institutionId, [...ids]) : sql`false`;
}

export type PaymentFilter = "pending" | "paid" | "overpaid" | "all";
export type CollectionFilters = {
  /** The year of each institution shown (`pickYears`). */
  yearIds: string[];
  institutionId?: string;
  gradeId?: string;
  divisionId?: string;
  payment?: PaymentFilter;
  /** Judges the payment filter by this term alone. */
  term?: Term;
  /**
   * The monthly view (ADR-041): a calendar month, "2027-10". The amount, the Pending and Nothing due filters and their
   * counts then read what is owed up to and including that month; `term` is ignored.
   */
  month?: string;
};

export type TermCell = { total: number; paid: number; due: boolean; state: TermState };

/** The day a term entry is from: what its receipt or its refund says; a carry has only the day it was done. */
const entryDay = () => sql`case ${termEntry.kind}
  when 'payment' then (select received_on from payment where id = ${termEntry.paymentId})
  when 'refund' then (select refunded_on from refund where id = ${termEntry.refundId})
  else (coalesce((select cancelled_at from payment where id = ${termEntry.paymentId}), ${termEntry.createdAt}) at time zone ${env().APP_TIMEZONE})::date end`;

/**
 * Paid per term (1-3) for each enrolment, up to a day when it is given: Σ term_entry, ONE grouped query for any number
 * of enrolments (plan M12 decision 14).
 */
async function paidByTerm(enrolmentIds: string[], q: Db | Tx = db(), until?: string) {
  const paid = new Map<string, [number, number, number]>();
  if (!enrolmentIds.length) return paid;
  const rows = await q
    .select({ id: termEntry.enrolmentId, term: termEntry.term, paid: sql<number>`sum(${termEntry.amount})::int` })
    .from(termEntry)
    .where(and(inArray(termEntry.enrolmentId, enrolmentIds), until ? sql`${entryDay()} <= ${until}` : undefined))
    .groupBy(termEntry.enrolmentId, termEntry.term);
  for (const r of rows) {
    const p = paid.get(r.id) ?? [0, 0, 0];
    p[r.term - 1] = r.paid;
    paid.set(r.id, p);
  }
  return paid;
}

/**
 * What a child who left still owes for the year (above 0), or is due back (below 0): all that stays charged, whether or
 * not its term has come, less what is held.
 */
export async function leftBalance(enrolmentId: string, q: Db | Tx = db()): Promise<number> {
  return (await leftBalances([enrolmentId], q)).get(enrolmentId) ?? 0;
}

/** `leftBalance` of many years at once, in a fixed number of queries. An approved plan is frozen: its rows alone. */
export async function leftBalances(enrolmentIds: string[], q: Db | Tx = db()) {
  const out = new Map<string, number>();
  if (!enrolmentIds.length) return out;
  // one at a time: `q` may be a transaction
  const plans = await q
    .select({
      id: enrolment.id,
      feePlanId: enrolment.feePlanId,
      admissionType: feePlan.admissionType,
      frozenAt: feePlan.frozenAt,
      ...keptYearColumns,
    })
    .from(enrolment)
    .innerJoin(feePlan, eq(feePlan.id, enrolment.feePlanId))
    .where(inArray(enrolment.id, enrolmentIds));
  const planIds = plans.map((p) => p.feePlanId);
  const lines = await q
    .select(planLineColumns)
    .from(feePlanLine)
    .leftJoin(area, eq(area.id, feePlanLine.areaId))
    .where(inArray(feePlanLine.feePlanId, planIds))
    .orderBy(asc(feePlanLine.sortOrder));
  const discounts = await q.select().from(discount).where(inArray(discount.feePlanId, planIds));
  const paid = await paidByTerm(enrolmentIds, q);
  for (const p of plans) {
    const rows = lines.filter((l) => l.feePlanId === p.feePlanId);
    // as studentFees: a plan with no tuition has nothing owed
    const total =
      p.frozenAt && rows.some((r) => r.kind === "tuition")
        ? computeFeePlan(
            feeInput(
              {
                frozen: true,
                year: keptYear(p),
                admissionType: p.admissionType,
                rows,
                discounts: discounts.filter((d) => d.feePlanId === p.feePlanId).map(engineDiscount),
              },
              null,
            ),
          ).totals.year
        : 0;
    const [t1, t2, t3] = paid.get(p.id) ?? [0, 0, 0];
    out.set(p.id, total - (t1 + t2 + t3));
  }
  return out;
}

const father = alias(guardian, "father");
const mother = alias(guardian, "mother");

/**
 * Enrolments as Fee accounts counts them: each one's three terms from its frozen plan and what is paid, and `pending`:
 * what is due and unpaid on `today`, or with `month` what is owed up to it. No scope of its own: `where` is the scope
 * (F1's, or a family's own years). `q` is a transaction when the figures must be those under its locks; `until` leaves
 * out what was paid after that day.
 */
export async function feeRows(
  where: (SQL | undefined)[],
  today: string,
  month?: string,
  q: Db | Tx = db(),
  until?: string,
) {
  const enrolments = await q
    .select({
      id: enrolment.id,
      studentId: student.id,
      studentName: student.fullName,
      admissionNo: student.admissionNo,
      institutionId: enrolment.institutionId,
      institutionName: institution.name,
      gradeId: grade.id,
      gradeName: grade.name,
      divisionId: enrolment.divisionId,
      divisionName: division.name,
      yearLabel: academicYear.label,
      yearEnds: academicYear.endDate,
      status: enrolment.status,
      fatherName: father.fullName,
      fatherPhone: father.mobile,
      motherName: mother.fullName,
      motherPhone: mother.mobile,
      feePlanId: enrolment.feePlanId,
      admissionType: feePlan.admissionType,
      frozen: sql<boolean>`${feePlan.frozenAt} is not null`,
      year: feeYearColumns,
      kept: keptYearColumns,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(feePlan, eq(feePlan.id, enrolment.feePlanId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .leftJoin(father, and(eq(father.familyId, student.familyId), eq(father.relation, "father")))
    .leftJoin(mother, and(eq(mother.familyId, student.familyId), eq(mother.relation, "mother")))
    .where(and(...where))
    .orderBy(asc(student.fullName), asc(student.admissionNo));

  const planIds = enrolments.map((e) => e.feePlanId);
  const reads = [
    () =>
      q
        .select(planLineColumns)
        .from(feePlanLine)
        .leftJoin(area, eq(area.id, feePlanLine.areaId))
        .where(inArray(feePlanLine.feePlanId, planIds))
        .orderBy(asc(feePlanLine.sortOrder)),
    () => q.select().from(discount).where(inArray(discount.feePlanId, planIds)),
    () =>
      paidByTerm(
        enrolments.map((e) => e.id),
        q,
        until,
      ),
  ] as const;
  // one at a time inside a transaction: it has one connection
  const [lines, discounts, paidOf] = !planIds.length
    ? [[], [], new Map<string, [number, number, number]>()]
    : q === db()
      ? await Promise.all([reads[0](), reads[1](), reads[2]()])
      : [await reads[0](), await reads[1](), await reads[2]()];
  const linesOf = new Map<string, PlanRow[]>();
  for (const l of lines) linesOf.set(l.feePlanId, [...(linesOf.get(l.feePlanId) ?? []), l]);
  const discountsOf = new Map<string, ReturnType<typeof engineDiscount>[]>();
  for (const d of discounts) discountsOf.set(d.feePlanId, [...(discountsOf.get(d.feePlanId) ?? []), engineDiscount(d)]);

  const rows = enrolments.map(({ feePlanId, admissionType, frozen, year, kept, ...e }) => {
    const plan = {
      frozen: true,
      year: keptYear(kept),
      admissionType,
      rows: linesOf.get(feePlanId) ?? [],
      discounts: discountsOf.get(feePlanId) ?? [],
    };
    // a plan without tuition (a pupil from before the system) has nothing to collect
    const fees = frozen && plan.rows.some((r) => r.kind === "tuition") ? computeFeePlan(feeInput(plan, null)) : null;
    const totals = fees?.terms ?? [0, 0, 0];
    const terms = totals.map((total, i): TermCell => {
      const due = isDue((i + 1) as Term, today, year);
      const paid = paidOf.get(e.id)?.[i] ?? 0;
      return { total, paid, due, state: termState(total, paid, due) };
    });
    // the monthly view: what each term owes up to the month less what it has been paid, never below 0 per term
    const toMonth =
      month && fees
        ? owedThroughMonth(fees, monthOf(month, fees.year.startDate)).reduce(
            (sum, owed, i) => sum + Math.max(owed - terms[i]!.paid, 0),
            0,
          )
        : 0;
    return { ...e, terms, plan: fees, pending: month ? toMonth : pendingOf(terms) };
  });
  return rows;
}

/**
 * The Students list (F1): one query for the enrolments in scope, one each for all their plan lines and discounts (three
 * for the whole list, never one per student), then the pure fee engine per plan. Paid per term is Σ term_entry, one more grouped query (M12).
 * `today` is an ISO date. Rows by name; `all` and `counts` (per payment filter) are under every other filter, for the
 * find box, which looks in every tab. `pending` is what is due and unpaid today, or with `f.month` what is owed up to
 * that month and unpaid (ADR-041).
 */
export async function collectionList(user: AuthUser, f: CollectionFilters, today: string) {
  const scope = collectionScope(user);
  if (!scope) throw new Error("Fee collection is not open to this user");
  const c: (SQL | undefined)[] = [scope, inArray(enrolment.academicYearId, f.yearIds)];
  if (f.institutionId) c.push(eq(enrolment.institutionId, f.institutionId));
  if (f.gradeId) c.push(eq(enrolment.gradeId, f.gradeId));
  if (f.divisionId) c.push(eq(enrolment.divisionId, f.divisionId));
  const rows = await feeRows(c, today, f.month);
  const view = (r: (typeof rows)[number]) => (f.term && !f.month ? [r.terms[f.term - 1]!] : r.terms);
  const matches = {
    pending: (r: (typeof rows)[number]) => (f.month ? r.pending : pendingOf(view(r))) > 0,
    // every due term Paid or "—", and nothing overpaid, due or not (a term paid ahead shows its state, Q23 A);
    // with a month: nothing owed up to it, and nothing overpaid
    paid: (r: (typeof rows)[number]) =>
      f.month
        ? r.pending === 0 && r.terms.every((t) => t.state !== "Overpaid")
        : view(r).every((t) => t.state !== "Overpaid" && (!t.due || t.state === "Paid" || t.state === "—")),
    overpaid: (r: (typeof rows)[number]) => view(r).some((t) => t.state === "Overpaid"),
    all: () => true,
  } satisfies Record<PaymentFilter, (r: (typeof rows)[number]) => boolean>;
  const counts = {
    pending: rows.filter(matches.pending).length,
    paid: rows.filter(matches.paid).length,
    overpaid: rows.filter(matches.overpaid).length,
    all: rows.length,
  };
  return { rows: rows.filter(matches[f.payment ?? "all"]), all: rows, counts };
}
export type CollectionRow = Awaited<ReturnType<typeof collectionList>>["rows"][number];

type YearsShown = { yearIds: string[]; institutionId?: string };

/**
 * Who still owes for a year before these, at that year's institution alone (DR-10, Y11): the rows of each earlier
 * year's own Pending tab.
 * shortcut: every earlier year is worked out in full; mark a year settled once some five of them make the page slow
 */
export async function owingBefore(user: AuthUser, { yearIds, institutionId }: YearsShown, today: string) {
  const earlier = await yearsBefore(yearIds);
  if (!earlier.length) return [];
  return (await collectionList(user, { yearIds: earlier, institutionId, payment: "pending" }, today)).rows;
}

/** How many students these rows are of, and what they owe together. */
const owing = (rows: CollectionRow[]) => ({
  students: new Set(rows.map((r) => r.studentId)).size,
  amount: rows.reduce((sum, r) => sum + r.pending, 0),
});

/** Fee accounts' lines on top (Y11): one for each earlier year at each institution that is still owed, the newest first. */
export async function earlierYears(user: AuthUser, f: YearsShown, today: string) {
  const rows = await owingBefore(user, f, today);
  return [...Map.groupBy(rows, (r) => `${r.institutionId} ${r.yearLabel}`).values()]
    .map((own) => {
      const { institutionId, institutionName, yearLabel } = own[0]!;
      return { institutionId, institutionName, yearLabel, ...owing(own) };
    })
    .sort((a, b) => b.yearLabel.localeCompare(a.yearLabel) || a.institutionName.localeCompare(b.institutionName));
}

/**
 * The dashboard's fee figures (the owner, 8 Dec 2026). **Today's collection** is the day as the payments log reads
 * it: money in by method, its receipts (a cancelled one counts nowhere), the day's refunds and the net. **Pending
 * now** is F1's Pending tab, and what earlier years still owe (DR-10): the students who owe something due today, and how
 * much. Null for someone who does not read fees; `today` is null without the payments log.
 */
export async function feeFigures(
  user: AuthUser,
  f: YearsShown,
  today: string,
  /** the whole list for the same filters, when the caller has it already: the pending ones are read from it */
  all?: Awaited<ReturnType<typeof collectionList>>,
) {
  if (!may(user, "fee.read")) return null;
  const [log, list, before] = await Promise.all([
    may(user, "payment.log") ? paymentsLog(user, { from: today, to: today, institutionId: f.institutionId }) : null,
    all ? { rows: all.rows.filter((r) => r.pending > 0) } : collectionList(user, { ...f, payment: "pending" }, today),
    owingBefore(user, f, today),
  ]);
  return {
    today: log && {
      ...log.totals,
      receipts: log.rows.filter((r) => r.kind === "payment" && !r.cancelled).length,
    },
    pending: owing([...list.rows, ...before]),
  };
}

/** What is due and unpaid: Σ (total − paid, not below 0) over the due terms. */
export const pendingOf = (terms: TermCell[]) =>
  terms.reduce((sum, t) => sum + (t.due ? Math.max(t.total - t.paid, 0) : 0), 0);

/**
 * One year's money from its frozen plan: the facts, the three terms and what is paid, the engine's plan. F2 reads it
 * behind `collectionScope`, a parent's Fees behind `familyYear`. No scope of its own: `scope` narrows, or the caller has
 * checked the year.
 */
export async function yearFees(enrolmentId: string, today: string, scope?: SQL) {
  const [e] = await db()
    .select({
      id: enrolment.id,
      institutionId: enrolment.institutionId,
      academicYearId: enrolment.academicYearId,
      applicationId: enrolment.applicationId,
      studentName: student.fullName,
      admissionNo: student.admissionNo,
      institutionName: institution.name,
      gradeName: grade.name,
      divisionName: division.name,
      status: enrolment.status,
      yearLabel: academicYear.label,
      year: feeYearColumns,
      fatherName: father.fullName,
      fatherPhone: father.mobile,
      feePlanId: enrolment.feePlanId,
      admissionType: feePlan.admissionType,
      frozen: sql<boolean>`${feePlan.frozenAt} is not null`,
      kept: keptYearColumns,
      planVersion: feePlan.version,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(feePlan, eq(feePlan.id, enrolment.feePlanId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .leftJoin(father, and(eq(father.familyId, student.familyId), eq(father.relation, "father")))
    .where(and(scope, eq(enrolment.id, enrolmentId)));
  if (!e) return null;
  const [rows, discounts, paidOf] = await Promise.all([
    db()
      .select(planLineColumns)
      .from(feePlanLine)
      .leftJoin(area, eq(area.id, feePlanLine.areaId))
      .where(eq(feePlanLine.feePlanId, e.feePlanId))
      .orderBy(asc(feePlanLine.sortOrder)),
    db().select().from(discount).where(eq(discount.feePlanId, e.feePlanId)),
    paidByTerm([e.id]),
  ]);
  const plan =
    e.frozen && rows.some((r) => r.kind === "tuition")
      ? computeFeePlan(
          feeInput(
            {
              frozen: true,
              year: keptYear(e.kept),
              admissionType: e.admissionType,
              rows,
              discounts: discounts.map(engineDiscount),
            },
            null,
          ),
        )
      : null;
  // amounts and months are the plan's own, when a term is due is the year's (ADR-050)
  const feeYear = plan?.year ?? e.year;
  const terms = ([1, 2, 3] as const).map((n) => {
    const total = plan?.terms[n - 1] ?? 0;
    const due = isDue(n, today, e.year);
    const paid = paidOf.get(e.id)?.[n - 1] ?? 0;
    return {
      n,
      months: monthRuns(feeYear.termMonths[n - 1], feeYear),
      dueFrom: termStart(n, e.year),
      total,
      paid,
      overpaid: Math.max(paid - total, 0), // what a carry or a refund may move (M14)
      due,
      state: termState(total, paid, due),
    };
  });
  return { e, rows, discounts, plan, feeYear, terms };
}

/**
 * F2: one pupil's money for the year (plan M11 decision 13): header facts, the term boxes, every fee line with its
 * months (the engine's own figures), discounts, and the plan's audited changes plus the approval, newest first. Null
 * outside `collectionScope`. Paid per term is Σ term_entry (M12).
 */
export async function studentFees(user: AuthUser, enrolmentId: string, today: string) {
  const scope = collectionScope(user);
  if (!scope) return null;
  const read = await yearFees(enrolmentId, today, scope);
  if (!read) return null;
  const { e, rows, discounts, plan, feeYear, terms } = read;
  const [log, payments, movements, notes] = await Promise.all([
    e.applicationId ? activityLog(e.applicationId) : [],
    studentPayments(e.id),
    studentMovements(e.id),
    feeNotes(e.id),
  ]);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const { overpaid, overpaidTerms } = yearBalance(terms);
  return {
    header: {
      institutionId: e.institutionId,
      studentName: e.studentName,
      admissionNo: e.admissionNo,
      institutionName: e.institutionName,
      grade: e.divisionName ? `${e.gradeName} · ${e.divisionName}` : e.gradeName,
      yearLabel: e.yearLabel,
      status: e.status,
      fatherName: e.fatherName,
      fatherPhone: e.fatherPhone,
      admissionType: e.admissionType,
      transportArea: plan?.lines.find((l) => l.kind === "transport")?.area ?? null,
    },
    terms,
    feeYear, // whose months the lines' `figures` are
    // paid above a term's total and not yet carried or refunded (round 13c.1): read only, the stored figures stay as they are
    overpaid,
    overpaidTerms,
    currentTerm: termOf(today, e.year), // F2's "Print term statement" opens this term
    year: {
      total: sum(terms.map((t) => t.total)),
      paid: sum(terms.map((t) => t.paid)),
      dueNow: pendingOf(terms),
      toCome: sum(terms.filter((t) => !t.due).map((t) => Math.max(0, t.total - t.paid))), // less any paid ahead
    },
    lines: (plan?.lines ?? []).map((l) => ({ ...l, figures: monthFigures(l, plan!) })),
    discounts: discounts.filter((d) => d.percent > 0 || d.flatAmount > 0).map(engineDiscount),
    // what F2's switches work on (M13): the plan as stored and its version
    plan: plan && {
      version: e.planVersion,
      admissionType: e.admissionType,
      rows,
      discounts: discounts.map(engineDiscount),
      // what F2's Add fee starts with (ADR-038): this month to the year's last, or this term
      addFrom: { months: joinTicks(today, plan.year).mask, term: termOf(today, plan.year) },
    },
    payments,
    movements,
    // live receipts less refunds (a refund row is −amount); carries net to zero
    paidThisYear:
      sum(payments.filter((p) => !p.cancelled).map((p) => p.amount)) +
      sum(movements.filter((m) => m.kind === "refund").map((m) => m.amount)),
    // the plan's changes and the payments, newest first
    activity: [
      ...log
        .filter((a) => a.title === "Fees changed" || a.reason === "approve")
        .map((a) => ({ ...a, notes: [] as string[] })),
      ...notes.map((n) => ({
        at: n.createdAt,
        actorName: n.actorName,
        reason: null as string | null,
        changes: [] as { label: string; from: string; to: string }[],
        ...noteLines(n),
      })),
      ...payments.map((p) => ({
        at: p.createdAt,
        actorName: p.takenBy,
        title: `collected ${formatAed(p.amount)} · ${MODE[p.mode]} · ${p.receiptNo}`,
        reason: null,
        changes: [],
        notes: [],
      })),
      // money moved after it was paid (M14): a cancellation, a carry, a refund, each with who and when
      ...payments.flatMap((p) =>
        p.cancelled
          ? [
              {
                at: p.cancelled.at,
                actorName: p.cancelled.by,
                title: p.imported
                  ? `cancelled payment ${p.receiptNo} carried over from the sheet · ${p.cancelled.reason}`
                  : `cancelled receipt ${p.receiptNo} · ${p.cancelled.creditNoteNo} · ${p.cancelled.reason}`,
                reason: null,
                changes: [],
                notes: [],
              },
            ]
          : [],
      ),
      ...movements
        .filter((m) => m.kind !== "carry_in") // a carry is one line, told from its source term
        .map((m) => ({
          at: m.at,
          actorName: m.by,
          title:
            m.kind === "refund"
              ? `refunded ${formatAed(-m.amount)} · Term ${m.term} · ${MODE[m.mode]} · ${m.creditNoteNo} · ${m.reason}`
              : `carried ${formatAed(-m.amount)} from Term ${m.term} to Term ${m.term + 1}`,
          reason: null,
          changes: [],
          notes: [],
        })),
    ].sort((a, b) => +b.at - +a.at),
  };
}

/** The UAE calendar day (UTC+4) of a moment, as an ISO date. */
const uaeDay = (d: Date) => new Date(d.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);

/**
 * One pupil's payments, newest first: what each paid to which terms, who took it, and its receipt document. The caller
 * has already checked `collectionScope`. A cancelled receipt stays listed with `cancelled` (its credit note, reason,
 * who and when); a live one has `cancelled: null`.
 */
export async function studentPayments(enrolmentId: string) {
  const cancelledBy = alias(userProfile, "cancelled_by_user");
  const credit = alias(document, "credit_note_doc");
  const rows = await db()
    .select({
      id: payment.id,
      receivedOn: payment.receivedOn,
      createdAt: payment.createdAt,
      receiptNo: payment.receiptNo,
      mode: payment.mode,
      reference: payment.reference,
      amount: payment.amount,
      imported: payment.imported,
      documentId: document.id,
      takenBy: sql<string>`coalesce(${userProfile.fullName}, ${ONLINE_TAKER})`,
      cancelledAt: payment.cancelledAt,
      cancelReason: payment.cancelReason,
      creditNoteNo: payment.creditNoteNo,
      cancelledByName: cancelledBy.fullName,
      creditNoteId: credit.id,
    })
    .from(payment)
    .leftJoin(document, and(eq(document.paymentId, payment.id), eq(document.kind, "receipt")))
    .leftJoin(credit, and(eq(credit.paymentId, payment.id), eq(credit.kind, "credit_note")))
    .leftJoin(userProfile, eq(userProfile.userId, payment.createdBy))
    .leftJoin(cancelledBy, eq(cancelledBy.userId, payment.cancelledBy))
    .where(eq(payment.enrolmentId, enrolmentId))
    .orderBy(desc(payment.receivedOn), desc(payment.createdAt));
  const entries = rows.length
    ? await db()
        .select({ paymentId: termEntry.paymentId, term: termEntry.term, amount: termEntry.amount })
        .from(termEntry)
        .where(and(eq(termEntry.enrolmentId, enrolmentId), eq(termEntry.kind, "payment")))
        .orderBy(asc(termEntry.term))
    : [];
  return rows.map(({ cancelledAt, cancelReason, creditNoteNo, cancelledByName, creditNoteId, ...r }) => ({
    ...r,
    terms: entries.filter((x) => x.paymentId === r.id).map((x) => ({ term: x.term, amount: x.amount })),
    cancelled: cancelledAt
      ? {
          at: cancelledAt,
          by: cancelledByName,
          reason: cancelReason ?? "",
          creditNoteNo: creditNoteNo ?? "",
          creditNoteId,
        }
      : null,
  }));
}

/**
 * Money moved after it was paid (M14), newest first: a carry is two rows (`carry_out` −x on its term, `carry_in` +x on
 * the next), a refund one row with its refund letter and credit note. `on` is the day it happened (UAE). The caller
 * has already checked `collectionScope`.
 */
export async function studentMovements(enrolmentId: string) {
  const letter = alias(document, "refund_letter_doc");
  const note = alias(document, "refund_credit_doc");
  const [carries, refunds] = await Promise.all([
    db()
      .select({
        id: termEntry.id,
        kind: termEntry.kind,
        term: termEntry.term,
        amount: termEntry.amount,
        at: termEntry.createdAt,
        by: userProfile.fullName,
      })
      .from(termEntry)
      .leftJoin(userProfile, eq(userProfile.userId, termEntry.createdBy))
      .where(and(eq(termEntry.enrolmentId, enrolmentId), inArray(termEntry.kind, ["carry_out", "carry_in"]))),
    db()
      .select({
        id: refund.id,
        term: refund.term,
        amount: refund.amount,
        on: refund.refundedOn,
        at: refund.createdAt,
        mode: refund.mode,
        reference: refund.reference,
        reason: refund.reason,
        creditNoteNo: refund.creditNoteNo,
        by: userProfile.fullName,
        letterId: letter.id,
        creditNoteId: note.id,
      })
      .from(refund)
      .leftJoin(letter, and(eq(letter.refundId, refund.id), eq(letter.kind, "refund_letter")))
      .leftJoin(note, and(eq(note.refundId, refund.id), eq(note.kind, "credit_note")))
      .leftJoin(userProfile, eq(userProfile.userId, refund.createdBy))
      .where(eq(refund.enrolmentId, enrolmentId)),
  ]);
  return [
    ...carries.map((c) => ({
      id: c.id,
      kind: c.kind as "carry_out" | "carry_in",
      term: c.term,
      amount: c.amount,
      on: uaeDay(c.at),
      at: c.at,
      by: c.by,
    })),
    ...refunds.map((r) => ({
      id: r.id,
      kind: "refund" as const,
      term: r.term,
      amount: -r.amount,
      on: r.on,
      at: r.at,
      by: r.by,
      mode: r.mode,
      reference: r.reference,
      reason: r.reason,
      creditNoteNo: r.creditNoteNo,
      letterId: r.letterId,
      creditNoteId: r.creditNoteId,
    })),
  ].sort((a, b) => +b.at - +a.at);
}

/** F3's figures: what each term still owes (never below 0) with its due date, and the year balance. Null outside scope. */
export async function owedFor(user: AuthUser, enrolmentId: string, today: string) {
  const f = await studentFees(user, enrolmentId, today);
  if (!f) return null;
  return {
    institutionId: f.header.institutionId,
    institutionName: f.header.institutionName,
    studentName: f.header.studentName,
    admissionNo: f.header.admissionNo,
    grade: f.header.grade,
    fatherName: f.header.fatherName, // whoever pays gives this name at the desk
    terms: f.terms.map((t) => ({
      n: t.n,
      total: t.total,
      due: t.due,
      dueFrom: t.dueFrom,
      owed: Math.max(t.total - t.paid, 0),
    })),
    balance: f.year.total - f.year.paid,
    dueNow: f.year.dueNow,
    overpaid: f.overpaid,
    overpaidTerms: f.overpaidTerms,
  };
}

/** Whether this user may open (and so switch on) this enrolment's F2: `collectionScope` (plan M13 decision 12). */
export async function inCollectionScope(user: AuthUser, enrolmentId: string) {
  const scope = collectionScope(user);
  if (!scope) return false;
  const [e] = await db()
    .select({ id: enrolment.id })
    .from(enrolment)
    .where(and(scope, eq(enrolment.id, enrolmentId)));
  return !!e;
}

/** The enrolment of an approved form when this user may open its F2 (same scope as the list), else null. */
export async function feesEnrolmentId(user: AuthUser, applicationId: string) {
  const scope = collectionScope(user);
  if (!scope) return null;
  const [e] = await db()
    .select({ id: enrolment.id })
    .from(enrolment)
    .where(and(eq(enrolment.applicationId, applicationId), scope));
  return e?.id ?? null;
}

/** F2's saves of the fee lines and discounts, newest first (plan M13 decision 7); the caller has checked `collectionScope`. */
export async function feeNotes(enrolmentId: string) {
  return db()
    .select({
      id: feeChangeNote.id,
      createdAt: feeChangeNote.createdAt,
      summary: feeChangeNote.summary,
      note: feeChangeNote.note,
      actorName: userProfile.fullName,
    })
    .from(feeChangeNote)
    .leftJoin(userProfile, eq(userProfile.userId, feeChangeNote.createdBy))
    .where(eq(feeChangeNote.enrolmentId, enrolmentId))
    .orderBy(desc(feeChangeNote.createdAt));
}

/** "unlocked fee lines", then "unticked December transport (330)", "reason: family away", "Term 2 3,622 → 3,292". */
export function noteLines(n: { summary: string; note: string | null }): { title: string; notes: string[] } {
  const parts = n.summary.split(" · ");
  if (n.note) {
    const i = parts.findIndex((p) => /^Term \d/.test(p)); // the reason goes before the term figures
    parts.splice(i < 0 ? parts.length : i, 0, `reason: ${n.note}`);
  }
  if (/^(Withdrawn|Back|Corrected)/.test(n.summary)) return { title: parts[0]!, notes: parts.slice(1) };
  return { title: `unlocked ${n.summary.startsWith("officer discount") ? "discounts" : "fee lines"}`, notes: parts };
}

/** The enrolment a payment belongs to, so an action can check its institution before the workflow runs. */
export async function paymentEnrolmentId(paymentId: string): Promise<string | null> {
  const [r] = await db().select({ id: payment.enrolmentId }).from(payment).where(eq(payment.id, paymentId));
  return r?.id ?? null;
}
