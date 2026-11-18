// Screen 12 reads: the students list and the opened student's record (M9a).
import { and, asc, eq, getTableColumns, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { feeInput, type PlanRow } from "@/lib/applications/fee-plan";
import { institutionsFor, type AuthUser } from "@/lib/authz";
import { computeFeePlan } from "@/lib/fees";
import type { EnrolmentStatus } from "@/lib/workflows/transitions";
import { escapeLike, LIST_CAP } from "./applications";
import { db } from "./client";
import { area, discount, division, enrolment, feePlan, feePlanLine, grade, institution, student } from "./schema";

/** Whose enrolment it is and where: every screen 12 action is authorized against this institution. */
export const enrolmentScope = async (id: string) =>
  (
    await db()
      .select({ institutionId: enrolment.institutionId, studentId: enrolment.studentId })
      .from(enrolment)
      .where(eq(enrolment.id, id))
  )[0] ?? null;

export type StudentFilters = {
  yearId: string;
  institutionId?: string;
  gradeId?: string;
  divisionId?: string;
  status?: EnrolmentStatus;
  q?: string;
};

/**
 * Screen 12: each row is a student's enrolment for the year, in the user's institutions, by name. The screen stops at
 * LIST_CAP rows; `limit: null` (the export) returns every row.
 */
export async function studentsList(user: AuthUser, f: StudentFilters, opts: { limit?: number | null } = {}) {
  const ids = institutionsFor(user);
  const c: (SQL | undefined)[] = [
    eq(enrolment.academicYearId, f.yearId),
    ids === null ? undefined : ids.length ? inArray(enrolment.institutionId, [...ids]) : sql`false`,
  ];
  if (f.institutionId) c.push(eq(enrolment.institutionId, f.institutionId));
  if (f.gradeId) c.push(eq(enrolment.gradeId, f.gradeId));
  if (f.divisionId) c.push(eq(enrolment.divisionId, f.divisionId));
  if (f.status) c.push(eq(enrolment.status, f.status));
  const q = f.q?.trim().slice(0, 80);
  if (q) c.push(or(ilike(student.fullName, `%${escapeLike(q)}%`), ilike(student.admissionNo, `%${escapeLike(q)}%`)));
  const query = db()
    .select({
      id: enrolment.id,
      version: enrolment.version,
      studentId: student.id,
      admissionNo: student.admissionNo,
      studentName: student.fullName,
      institutionId: enrolment.institutionId,
      institutionName: institution.name,
      gradeName: grade.name,
      divisionName: division.name,
      admissionType: enrolment.admissionType,
      enrolmentStatus: enrolment.status,
      studentStatus: student.status,
      feePlanId: enrolment.feePlanId,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .where(and(...c))
    .orderBy(asc(student.fullName), asc(student.admissionNo))
    .$dynamic();
  const rows = await (opts.limit === null ? query : query.limit(opts.limit ?? LIST_CAP));
  const fees = await feesOf(rows.map((r) => r.feePlanId));
  return rows.map(({ feePlanId, ...r }) => ({ ...r, ...(fees.get(feePlanId) ?? { fee: null, feeHint: null }) }));
}
export type StudentRow = Awaited<ReturnType<typeof studentsList>>[number];

const group = <T, K>(items: T[], key: (t: T) => K) => {
  const m = new Map<K, T[]>();
  for (const t of items) m.set(key(t), [...(m.get(key(t)) ?? []), t]);
  return m;
};

/**
 * Each frozen plan's year total from the fee engine, and the hint "discount · differs from standard" (screen 12). Three
 * queries for the whole list, then the pure engine per plan. A plan without lines (a pupil from before the system) has
 * no total.
 */
async function feesOf(planIds: string[]) {
  const out = new Map<string, { fee: number | null; feeHint: string | null }>();
  if (!planIds.length) return out;
  const [plans, lines, discounts] = await Promise.all([
    db()
      .select({ id: feePlan.id, admissionType: feePlan.admissionType, frozenAt: feePlan.frozenAt })
      .from(feePlan)
      .where(inArray(feePlan.id, planIds)),
    db()
      .select({ ...getTableColumns(feePlanLine), areaName: area.name })
      .from(feePlanLine)
      .leftJoin(area, eq(area.id, feePlanLine.areaId))
      .where(inArray(feePlanLine.feePlanId, planIds))
      .orderBy(asc(feePlanLine.sortOrder)),
    db().select().from(discount).where(inArray(discount.feePlanId, planIds)).orderBy(asc(discount.kind)),
  ]);
  const linesOf = group(lines, (l) => l.feePlanId);
  const discountsOf = group(discounts, (d) => d.feePlanId);
  for (const p of plans) {
    const rows: PlanRow[] = linesOf.get(p.id) ?? [];
    const given = discountsOf.get(p.id) ?? [];
    if (!p.frozenAt || !rows.some((r) => r.kind === "tuition")) continue;
    const plan = {
      frozen: true,
      admissionType: p.admissionType,
      rows,
      discounts: given.map((d) => ({ kind: d.kind, name: d.name, percent: d.percent, flat: d.flatAmount })),
    };
    const hint = [
      given.length ? "discount" : null,
      rows.some((r) => r.isOverridden || r.isRemoved || r.kind === "adhoc") ? "differs from standard" : null,
    ].filter(Boolean);
    out.set(p.id, { fee: computeFeePlan(feeInput(plan, null)).totals.year, feeHint: hint.join(" · ") || null });
  }
  return out;
}
