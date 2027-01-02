// Screen 12 reads: the students list and the opened student's record (M9a).
import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { feeInput, type PlanRow } from "@/lib/applications/fee-plan";
import { authorize, institutionsFor, type Action, type AuthUser } from "@/lib/authz";
import { computeFeePlan } from "@/lib/fees";
import type { EnrolmentStatus } from "@/lib/workflows/transitions";
import { lastLeft } from "@/lib/years";
import { escapeLike, LIST_CAP, today } from "./applications";
import { leftBalance } from "./collection";
import { engineDiscount, keptYear, keptYearColumns, planLineColumns } from "./fee-plan";
import { db, type Db, type Tx } from "./client";
import { certified, latestDocument } from "./documents";
import { isLive } from "./family/children";
import { waiting } from "./reregistration";
import { busLine } from "./transport/places";
import {
  academicYear,
  area,
  discount,
  division,
  enrolment,
  family,
  feePlan,
  feePlanLine,
  grade,
  guardian,
  institution,
  student,
} from "./schema";

/** Whose enrolment it is and where: every screen 12 action is authorized against this institution. */
export const enrolmentScope = async (id: string) =>
  (
    await db()
      .select({ institutionId: enrolment.institutionId, studentId: enrolment.studentId, studentStatus: student.status })
      .from(enrolment)
      .innerJoin(student, eq(student.id, enrolment.studentId))
      .where(eq(enrolment.id, id))
  )[0] ?? null;

/** Every child of this child's family, the child too. */
export const familyChildren = async (studentId: string, q: Db | Tx = db()) =>
  (
    await q
      .select({ id: student.id })
      .from(student)
      .where(
        inArray(student.familyId, q.select({ id: student.familyId }).from(student).where(eq(student.id, studentId))),
      )
  ).map((s) => s.id);

/**
 * Whether this institution's office may change these children's details (DR-42, A14): one child for their own, the
 * family's children for what is the family's. It does while one has a year there that has not ended or a balance there
 * either way; and once no institution has a year of theirs that has not ended, where one of them last was.
 */
export async function officeHolds(studentIds: string[], institutionId: string, q: Db | Tx = db()) {
  const years = await q
    .select({
      id: enrolment.id,
      studentId: enrolment.studentId,
      institutionId: enrolment.institutionId,
      status: enrolment.status,
      startDate: academicYear.startDate,
      endedOn: enrolment.statusEffectiveDate,
    })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .where(inArray(enrolment.studentId, studentIds))
    .orderBy(desc(academicYear.startDate));
  const open = years.filter((y) => y.status === "approved" || y.status === "enrolled");
  const here = (y: (typeof years)[number]) => y.institutionId === institutionId;
  if (open.some(here)) return true;
  if (!open.length && [...Map.groupBy(years, (y) => y.studentId).values()].some((own) => here(lastLeft(own))))
    return true;
  // one at a time: `q` may be a transaction, and the first balance settles it
  for (const y of years) if (here(y) && (await leftBalance(y.id, q))) return true;
  return false;
}

export type StudentFilters = {
  /** The year of each institution shown (`pickYears`). */
  yearIds: string[];
  institutionId?: string;
  gradeId?: string;
  divisionId?: string;
  status?: EnrolmentStatus;
  q?: string;
};

const readsFees = (user: AuthUser, institutionId: string) => authorize(user, "fee.read", { institutionId }).ok;

/** Whether the list has a Fee column: the user reads fees in the institution shown, or in one of those they list. */
export function feesListed(user: AuthUser, institutionId?: string) {
  const ids = institutionId ? [institutionId] : institutionsFor(user, "student.unlock.details");
  return ids === null || ids.some((id) => readsFees(user, id));
}

/**
 * Screen 12: each row is a student's enrolment for the year, in the user's institutions, by name. The screen stops at
 * LIST_CAP rows; `limit: null` (the export) returns every row. A row has its fee and the hint only where the user reads
 * fees: a coordinator is sent neither.
 */
export async function studentsList(user: AuthUser, f: StudentFilters, opts: { limit?: number | null } = {}) {
  const ids = institutionsFor(user, "student.unlock.details");
  const c: (SQL | undefined)[] = [
    inArray(enrolment.academicYearId, f.yearIds),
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
  const fees = await feesOf(rows.filter((r) => readsFees(user, r.institutionId)).map((r) => r.feePlanId));
  return rows.map(({ feePlanId, ...r }): typeof r & Partial<RowFee> =>
    readsFees(user, r.institutionId) ? { ...r, ...(fees.get(feePlanId) ?? { fee: null, feeHint: null }) } : r,
  );
}
export type StudentRow = Awaited<ReturnType<typeof studentsList>>[number];
type RowFee = { fee: number | null; feeHint: string | null };

const group = <T, K>(items: T[], key: (t: T) => K) => {
  const m = new Map<K, T[]>();
  for (const t of items) {
    const list = m.get(key(t));
    if (list) list.push(t);
    else m.set(key(t), [t]);
  }
  return m;
};

/**
 * Each frozen plan's year total from the fee engine, and the hint "discount · differs from standard" (screen 12). Three
 * queries for the whole list, then the pure engine per plan. A plan without lines (a pupil from before the system) has
 * no total.
 */
async function feesOf(planIds: string[]) {
  const out = new Map<string, RowFee>();
  if (!planIds.length) return out;
  const [plans, lines, discounts] = await Promise.all([
    db()
      .select({
        id: feePlan.id,
        admissionType: feePlan.admissionType,
        frozenAt: feePlan.frozenAt,
        ...keptYearColumns,
      })
      .from(feePlan)
      .where(inArray(feePlan.id, planIds)),
    db()
      .select(planLineColumns)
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
      year: keptYear(p),
      admissionType: p.admissionType,
      rows,
      discounts: given.map(engineDiscount),
    };
    const hint = [
      given.length ? "discount" : null,
      rows.some((r) =>
        r.kind === "adhoc"
          ? !r.isRemoved && (r.chargeBasis === "one_time" || r.monthMask !== 0)
          : r.isOverridden || r.isRemoved,
      )
        ? "differs from standard"
        : null,
    ].filter(Boolean);
    out.set(p.id, { fee: computeFeePlan(feeInput(plan, null)).totals.year, feeHint: hint.join(" · ") || null });
  }
  return out;
}

/** The "Grade · division" filter: the grades and divisions that have students in these years in the user's institutions. */
export async function classChoices(user: AuthUser, yearIds: string[], action: Action) {
  const ids = institutionsFor(user, action);
  const rows = await db()
    .selectDistinct({
      gradeId: grade.id,
      gradeName: grade.name,
      sequence: grade.sequence,
      divisionId: division.id,
      divisionName: division.name,
    })
    .from(enrolment)
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .where(
      and(
        inArray(enrolment.academicYearId, yearIds),
        ids === null ? undefined : ids.length ? inArray(enrolment.institutionId, [...ids]) : sql`false`,
      ),
    )
    .orderBy(asc(grade.sequence), asc(grade.name), asc(division.name));
  const out: { value: string; label: string }[] = [];
  const grades = new Set<string>();
  for (const r of rows) {
    if (!grades.has(r.gradeId)) {
      grades.add(r.gradeId);
      out.push({ value: `grade:${r.gradeId}`, label: r.gradeName });
    }
    if (r.divisionId) out.push({ value: `division:${r.divisionId}`, label: `${r.gradeName} · ${r.divisionName}` });
  }
  return out;
}

export type Parent = "Name" | "Profession" | "Mobile" | "Whatsapp" | "Email";
/** The admission form's details, as screen 5 shows a form and screen 12 a student (field names are the form's). */
export type RecordData = {
  /** Screen 12 only: the father, mother, home and login email are the family's, saved from any child's page. */
  familyId?: string;
  familyVersion?: number;
  version: number;
  studentName: string;
  dob: string;
  gender: "girl" | "boy";
  nationalityState: string | null;
  emiratesId: string | null;
  emiratesIdValidTo: string | null;
  mobile: string | null;
  whatsapp: string | null;
  email: string | null;
  previousSchool: string | null;
  completedClass: string | null;
  schoolCountry: string | null;
  curriculum: string | null;
  areaId: string | null;
  areaName: string | null;
  villaDetails: string | null;
  transportOptIn: boolean;
  /** The last day after a stop (stage 3); a form has none. */
  transportUntil?: string | null;
  pickupPoint: string | null;
} & { [K in `${"father" | "mother"}${Parent}`]: string | null };

/**
 * The opened student (screen 12): their record in the form's field names, and the enrolment's facts for the header and
 * Change status. The caller has authorized against `institutionId`; the balance is only for who reads fees there. Null
 * when unknown.
 */
export async function studentRecord(enrolmentId: string, user: AuthUser) {
  const [r] = await db()
    .select({
      e: enrolment,
      s: student,
      f: family,
      areaName: area.name,
      yearLabel: academicYear.label,
      year: { from: academicYear.startDate, to: academicYear.endDate },
      institutionName: institution.name,
      gradeName: grade.name,
      divisionName: division.name,
      certified,
      waits: waiting,
    })
    .from(enrolment)
    .innerJoin(student, eq(student.id, enrolment.studentId))
    .innerJoin(family, eq(family.id, student.familyId))
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    .innerJoin(institution, eq(institution.id, enrolment.institutionId))
    .innerJoin(grade, eq(grade.id, enrolment.gradeId))
    .leftJoin(division, eq(division.id, enrolment.divisionId))
    .leftJoin(area, eq(area.id, enrolment.areaId))
    .where(eq(enrolment.id, enrolmentId));
  if (!r) return null;
  const { e, s } = r;
  const children = await familyChildren(s.id);
  const [guardians, idCard, otCard, certificate, balance, bus, child, parents] = await Promise.all([
    db().select().from(guardian).where(eq(guardian.familyId, s.familyId)),
    latestDocument(db(), e.id, "id_card"),
    latestDocument(db(), e.id, "ot_card"),
    r.certified ? latestDocument(db(), e.id, "leaving_certificate") : null,
    e.status === "withdrawn" && readsFees(user, e.institutionId) ? leftBalance(e.id) : null,
    // a withdrawal dated ahead keeps the line until the day (gap 20)
    busLine({
      id: e.id,
      uses: e.transportOptIn,
      until: e.transportUntil,
      status: isLive({ status: e.status, endedOn: e.statusEffectiveDate }, today()) ? "enrolled" : e.status,
    }),
    officeHolds([s.id], e.institutionId),
    officeHolds(children, e.institutionId),
  ]);
  const parent = (relation: "father" | "mother") => {
    const g = guardians.find((x) => x.relation === relation);
    return {
      [`${relation}Name`]: g?.fullName ?? null,
      [`${relation}Profession`]: g?.profession ?? null,
      [`${relation}Mobile`]: g?.mobile ?? null,
      [`${relation}Whatsapp`]: g?.whatsapp ?? null,
      [`${relation}Email`]: g?.email ?? null,
    } as { [K in `${typeof relation}${Parent}`]: string | null };
  };
  const record = {
    version: s.version,
    familyId: r.f.id,
    familyVersion: r.f.version,
    studentName: s.fullName,
    dob: s.dob,
    gender: s.gender,
    nationalityState: s.nationalityState,
    emiratesId: s.emiratesId,
    emiratesIdValidTo: s.emiratesIdValidTo,
    mobile: s.mobile,
    whatsapp: s.whatsapp,
    email: r.f.loginEmail,
    previousSchool: s.previousSchool,
    completedClass: s.completedClass,
    schoolCountry: s.schoolCountry,
    curriculum: s.curriculum,
    areaId: e.areaId,
    areaName: r.areaName,
    villaDetails: r.f.villaDetails,
    transportOptIn: e.transportOptIn,
    transportUntil: e.transportUntil,
    pickupPoint: e.pickupPoint,
    ...parent("father"),
    ...parent("mother"),
  } as RecordData;
  return {
    record,
    /** Whether this office may change the child's details, and the family's (`officeHolds`). */
    holds: { child, family: parents },
    /** The Transport part's Bus line (T12). */
    bus,
    /** Health (T12): the student's own, apart from the sections screen 5 shares. */
    health: {
      conditions: s.healthConditions,
      allergies: s.healthAllergies,
      medication: s.healthMedication,
      notes: s.healthNotes,
    },
    /** Withdrawn: what is still owed (above 0) or due back (below 0); null too for who reads no fees here. */
    balance,
    enrolment: {
      id: e.id,
      studentId: s.id,
      /** The day it ended, for a withdrawn or completed one. */
      endedOn: ["withdrawn", "completed"].includes(e.status) ? e.statusEffectiveDate : null,
      version: e.version,
      status: e.status,
      institutionId: e.institutionId,
      academicYearId: e.academicYearId,
      gradeId: e.gradeId,
      divisionId: e.divisionId,
    },
    student: {
      admissionNo: s.admissionNo,
      status: s.status,
      photoPath: s.photoPath,
      emiratesIdDocPath: s.emiratesIdDocPath,
      sponsorEmiratesIdDocPath: s.sponsorEmiratesIdDocPath,
      passportDocPath: s.passportDocPath,
      otherDocPath: s.otherDocPath,
    },
    yearLabel: r.yearLabel,
    year: r.year,
    institutionName: r.institutionName,
    klass: `${r.gradeName} · ${r.divisionName ?? "none"}`,
    /** The current ID and OT cards (Q21 A, 3 Dec 2026): set once the enrolment has a division. */
    cards: e.divisionId && idCard && otCard ? { id: idCard.id, ot: otCard.id } : null,
    /** The leaving certificate, while the leaving it tells of stands (Y10). */
    certificate: certificate?.id ?? null,
    /** The year is over and nobody has said yet what happens now (Y9). */
    waits: r.waits,
  };
}
