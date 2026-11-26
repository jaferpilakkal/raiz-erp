// Fee collection reads (Phase 2, M11): who may see whom, and the Students list with each term's state (plan M11 §Design).
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { feeInput, type PlanRow } from "@/lib/applications/fee-plan";
import { can, institutionsFor, type AuthUser } from "@/lib/authz";
import { computeFeePlan } from "@/lib/fees";
import { isDue, termState, type Term, type TermState } from "@/lib/fees/terms";
import { db } from "./client";
import { engineDiscount, planLineColumns } from "./fee-plan";
import {
  academicYear,
  area,
  discount,
  division,
  enrolment,
  feePlan,
  feePlanLine,
  grade,
  guardian,
  institution,
  student,
} from "./schema";

/**
 * Which enrolments a user may see in fee collection (plan M11 decision 10, ADR-028): `fee.read` in their institutions;
 * an admission officer only those approved and without a division; an accountant and the super admin all from approval
 * onwards, withdrawn included. Null: no `fee.read` (or inactive), so nothing. One helper serves the list, the CSV and F2.
 */
export function collectionScope(user: AuthUser): SQL | null {
  if (!user.isActive || !can[user.role].has("fee.read")) return null;
  const ids = institutionsFor(user);
  return (
    and(
      ids === null ? undefined : ids.length ? inArray(enrolment.institutionId, [...ids]) : sql`false`,
      user.role === "admission_officer"
        ? and(eq(enrolment.status, "approved"), sql`${enrolment.divisionId} is null`)
        : undefined,
    ) ?? sql`true`
  ); // the super admin has no condition
}

export type PaymentFilter = "pending" | "paid" | "overpaid" | "all";
export type CollectionFilters = {
  yearId: string;
  institutionId?: string;
  gradeId?: string;
  divisionId?: string;
  payment?: PaymentFilter;
  /** Judges the payment filter by this term alone. */
  term?: Term;
};

export type TermCell = { total: number; paid: number; due: boolean; state: TermState };

const father = alias(guardian, "father");
const mother = alias(guardian, "mother");

/**
 * The Students list (F1): one query for the enrolments in scope, one each for all their plan lines and discounts (three
 * for the whole list, never one per student), then the pure fee engine per plan. Paid is 0 until payments exist (M12).
 * `today` is an ISO date. Rows by name; `counts` per payment filter under every other filter.
 */
export async function collectionList(user: AuthUser, f: CollectionFilters, today: string) {
  const scope = collectionScope(user);
  if (!scope) throw new Error("Fee collection is not open to this user");
  const c: (SQL | undefined)[] = [scope, eq(enrolment.academicYearId, f.yearId)];
  if (f.institutionId) c.push(eq(enrolment.institutionId, f.institutionId));
  if (f.gradeId) c.push(eq(enrolment.gradeId, f.gradeId));
  if (f.divisionId) c.push(eq(enrolment.divisionId, f.divisionId));
  const enrolments = await db()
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
      status: enrolment.status,
      fatherPhone: father.mobile,
      motherPhone: mother.mobile,
      feePlanId: enrolment.feePlanId,
      admissionType: feePlan.admissionType,
      frozen: sql<boolean>`${feePlan.frozenAt} is not null`,
      yearStart: academicYear.startDate,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(feePlan, eq(feePlan.id, enrolment.feePlanId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .leftJoin(father, and(eq(father.studentId, student.id), eq(father.relation, "father")))
    .leftJoin(mother, and(eq(mother.studentId, student.id), eq(mother.relation, "mother")))
    .where(and(...c))
    .orderBy(asc(student.fullName), asc(student.admissionNo));

  const planIds = enrolments.map((e) => e.feePlanId);
  const [lines, discounts] = planIds.length
    ? await Promise.all([
        db()
          .select(planLineColumns)
          .from(feePlanLine)
          .leftJoin(area, eq(area.id, feePlanLine.areaId))
          .where(inArray(feePlanLine.feePlanId, planIds))
          .orderBy(asc(feePlanLine.sortOrder)),
        db().select().from(discount).where(inArray(discount.feePlanId, planIds)),
      ])
    : [[], []];
  const linesOf = new Map<string, PlanRow[]>();
  for (const l of lines) linesOf.set(l.feePlanId, [...(linesOf.get(l.feePlanId) ?? []), l]);
  const discountsOf = new Map<string, ReturnType<typeof engineDiscount>[]>();
  for (const d of discounts) discountsOf.set(d.feePlanId, [...(discountsOf.get(d.feePlanId) ?? []), engineDiscount(d)]);

  const rows = enrolments.map(({ feePlanId, admissionType, frozen, yearStart, ...e }) => {
    const plan = {
      frozen: true,
      admissionType,
      rows: linesOf.get(feePlanId) ?? [],
      discounts: discountsOf.get(feePlanId) ?? [],
    };
    // a plan without tuition (a pupil from before the system) has nothing to collect
    const totals =
      frozen && plan.rows.some((r) => r.kind === "tuition") ? computeFeePlan(feeInput(plan, null)).terms : [0, 0, 0];
    const terms = totals.map((total, i): TermCell => {
      const due = isDue((i + 1) as Term, today, yearStart);
      return { total, paid: 0, due, state: termState(total, 0, due) };
    });
    return { ...e, terms, pending: pendingOf(terms) };
  });
  const view = (r: (typeof rows)[number]) => (f.term ? [r.terms[f.term - 1]!] : r.terms);
  const matches = {
    pending: (r: (typeof rows)[number]) => pendingOf(view(r)) > 0,
    // every due term Paid or "—", and nothing overpaid
    paid: (r: (typeof rows)[number]) => view(r).every((t) => !t.due || t.state === "Paid" || t.state === "—"),
    overpaid: (r: (typeof rows)[number]) => view(r).some((t) => t.state === "Overpaid"),
    all: () => true,
  } satisfies Record<PaymentFilter, (r: (typeof rows)[number]) => boolean>;
  const counts = {
    pending: rows.filter(matches.pending).length,
    paid: rows.filter(matches.paid).length,
    overpaid: rows.filter(matches.overpaid).length,
    all: rows.length,
  };
  return { rows: rows.filter(matches[f.payment ?? "all"]), counts };
}
export type CollectionRow = Awaited<ReturnType<typeof collectionList>>["rows"][number];

/** What is due and unpaid: Σ (total − paid, not below 0) over the due terms. */
const pendingOf = (terms: TermCell[]) => terms.reduce((sum, t) => sum + (t.due ? Math.max(t.total - t.paid, 0) : 0), 0);
