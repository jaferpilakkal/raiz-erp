import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { computeFlags, type Flag } from "@/lib/applications/flags";
import { institutionsForAny, type Action, type AuthUser } from "@/lib/authz";
import { env } from "@/lib/env";
import { db } from "./client";
import type { ApplicationStatus, EnrolmentStatus } from "@/lib/workflows/transitions";
import { academicYear, application, area, grade, institution, reRegistration, transportRate } from "./schema";
import { openingYears, yearNames, yearsFromOpening } from "./years";

export const STATUS_TABS = ["all", "submitted", "needs_info", "approved", "enrolled", "rejected"] as const;
export type StatusTab = (typeof STATUS_TABS)[number];
export const SIBLING_FILTERS = ["any", "none", "claimed", "verified", "not_eligible"] as const;
export type Filters = {
  status?: StatusTab;
  institutionId?: string;
  type?: "new" | "re_registration";
  sibling?: (typeof SIBLING_FILTERS)[number];
  q?: string;
  /** A school year by its name: only its forms that still wait (Y6), whatever `status` says. */
  year?: string;
};

/** Calendar date in the display timezone (Asia/Dubai), YYYY-MM-DD. */
export const today = (at = new Date()) => at.toLocaleDateString("en-CA", { timeZone: env().APP_TIMEZONE });

/** The dashboard counts what the user reviews and what they allocate: each institution counts if either grant is there. */
export const DASHBOARD_ACTIONS: readonly Action[] = ["application.review", "enrolment.allocate"];
/** The institutions the dashboard offers: those, and where the user reads fees, since the fee cards count there too. */
export const DASHBOARD_SCOPE: readonly Action[] = [...DASHBOARD_ACTIONS, "fee.read"];

const asList = (action: Action | readonly Action[]) => (Array.isArray(action) ? action : [action as Action]);

/** THE scope rule for every application list: super admin all, everyone else only where their grant has the action. */
function scopeOf(user: AuthUser, action: Action | readonly Action[]): SQL {
  const ids = institutionsForAny(user, asList(action));
  if (ids === null) return sql`true`;
  return ids.length ? inArray(application.institutionId, ids) : sql`false`;
}

/**
 * Where a form sits in the lists: its own status until approval, then its enrolment's once that moves on (Enrolled at
 * allocation), so "Approved" means awaiting a division. A subquery, so any query on `application` can use it.
 */
export type ListStatus = ApplicationStatus | Exclude<EnrolmentStatus, "approved">;
// written out qualified: drizzle drops the table name from columns in a single-table select, and a bare "id" in the
// subquery would then be the enrolment's own
export const listStatus = sql<ListStatus>`coalesce((select e.status::text from enrolment e
  where e.application_id = "application"."id" and e.status <> 'approved'), "application"."status"::text)`;

export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export function where(
  user: AuthUser,
  years: SQL,
  f: Filters,
  action: Action | readonly Action[] = "application.review",
): SQL {
  const c: (SQL | undefined)[] = [scopeOf(user, action), years];
  if (f.institutionId) c.push(eq(application.institutionId, f.institutionId));
  if (f.type) c.push(eq(application.admissionType, f.type));
  if (f.year)
    c.push(
      inArray(application.status, ["submitted", "needs_info"]),
      inArray(
        application.academicYearId,
        db().select({ id: academicYear.id }).from(academicYear).where(eq(academicYear.label, f.year)),
      ),
    );
  else if (f.status && f.status !== "all") c.push(sql`${listStatus} = ${f.status}`);
  if (f.sibling === "none") c.push(eq(application.siblingClaimed, false));
  if (f.sibling === "claimed") c.push(and(eq(application.siblingClaimed, true), isNull(application.siblingVerdict)));
  if (f.sibling === "verified" || f.sibling === "not_eligible") c.push(eq(application.siblingVerdict, f.sibling));
  const q = f.q?.trim().slice(0, 80);
  if (q) {
    const like = `%${escapeLike(q)}%`;
    c.push(
      or(
        ilike(application.studentName, like),
        ilike(application.admissionNo, like),
        ilike(application.claimedAdmissionNo, like),
        ilike(application.mobile, like),
        ilike(application.reference, like),
      ),
    );
  }
  return and(...c)!;
}

/** Forms of these years only: the dashboard's figures keep to each institution's current year. */
export const inYears = (ids: string[]) => inArray(application.academicYearId, ids);

/**
 * What Submissions lists (audit §10.4 item 15): every form still waiting, for approval or for a division, whatever its
 * year, and all the forms of the year each institution's pages open on and after it.
 */
async function onSubmissions(user: AuthUser, action: Action | readonly Action[]) {
  const ids = await yearsFromOpening(institutionsForAny(user, asList(action)), today());
  return or(sql`${listStatus} in ('submitted', 'needs_info', 'approved')`, inYears(ids))!;
}

/**
 * Same name + date of birth on another form for the same time, any institution (requirements §6 Q15): each institution
 * has its own years, so their dates are compared. An answer the same child's parent took back is none. Written out
 * qualified, as `listStatus` is.
 */
export const duplicate = sql<boolean>`exists (
  select 1 from application b
  join academic_year theirs on theirs.id = b.academic_year_id
  join academic_year ours on ours.id = "application"."academic_year_id"
  where b.id <> "application"."id" and theirs.start_date <= ours.end_date and ours.start_date <= theirs.end_date
  and not coalesce(b.status = 'rejected' and b.student_id = "application"."student_id", false)
  and b.dob = "application"."dob" and lower(trim(b.student_name)) = lower(trim("application"."student_name")))`;

/**
 * A child's brothers and sisters, by id: of one family, or named on a form of theirs (two logins are two families) by the
 * office, which has not said "Not eligible".
 */
export const siblingIds = (child: SQL) => sql`
  select z.id from student x join student z on z.family_id = x.family_id and z.id <> x.id where x.id = ${child}
  union select w.sibling_student_id from enrolment v join application w on w.id = v.application_id
    where v.student_id = ${child} and w.sibling_verdict is distinct from 'not_eligible' and w.sibling_student_id is not null`;

/**
 * What a form that answers for a child at Raiz is checked by, besides its own fields (stage 5, Y6); empty for any other
 * form. `recordPhoto`: the photo the child has. `siblingWaits`: the discount it claims is not decided, and a brother's
 * or sister's own answer waits for a year of the same name, which does not hang on a sibling itself. `placeMoved`: this
 * year changed since, so that the child goes to another grade (this year's or the next one corrected) or has left.
 * Written out qualified, as `listStatus` is.
 */
export const answerChecks = {
  recordPhoto: sql<string | null>`(select s.photo_path from student s where s.id = "application"."student_id")`,
  siblingWaits: sql<boolean>`("application"."student_id" is not null and "application"."sibling_claimed"
    and "application"."sibling_verdict" is null and exists (
    select 1 from (${siblingIds(sql`"application"."student_id"`)}) as sib (id)
    join application b on b.student_id = sib.id and b.status in ('submitted', 'needs_info')
      and (not b.sibling_claimed or b.sibling_verdict is not null)
    join academic_year theirs on theirs.id = b.academic_year_id
    join re_registration r on r.application_id = b.id
    -- completed without a reason: by the night, while the answer waited (stage 5, Y9)
    join enrolment e on e.id = r.enrolment_id and (e.status in ('approved', 'enrolled')
      or (e.status = 'completed' and e.status_reason is null))
    where theirs.label = (select ours.label from academic_year ours where ours.id = "application"."academic_year_id")))`,
  placeMoved: sql<boolean>`("application"."status" in ('submitted', 'needs_info') and exists (
    select 1 from re_registration r join enrolment e on e.id = r.enrolment_id
    join academic_year y on y.id = e.academic_year_id
    left join next_grade n on n.grade_id = e.grade_id
    where r.application_id = "application"."id"
      -- an answer given once that year was over is of a child who waited or comes back: nothing moved since
      and (r.answered_at at time zone 'Asia/Dubai')::date <= y.end_date
      -- completed without a reason: by the night, while the answer waited
      and (e.status = 'withdrawn' or (e.status = 'completed' and e.status_reason is not null)
      or case when r.stays_at is null then n.next_grade_id else e.grade_id end
        is distinct from "application"."grade_id")))`,
  // an answer for next year keeps the child in their family, whatever its email (`approveApplication`)
  siblingEmail: sql<boolean>`exists (
    select 1 from student s join family f on f.id = s.family_id
    where s.id = "application"."sibling_student_id" and "application"."sibling_verdict" = 'verified'
      and "application"."status" in ('submitted', 'needs_info') and "application"."student_id" is null
      and f.login_email <> lower(btrim("application"."email")))`,
};

const row = {
  id: application.id,
  reference: application.reference,
  submittedAt: application.submittedAt,
  status: application.status,
  listStatus,
  admissionType: application.admissionType,
  admissionNo: application.admissionNo,
  claimedAdmissionNo: application.claimedAdmissionNo,
  studentName: application.studentName,
  institutionId: application.institutionId,
  institutionName: institution.name,
  gradeName: grade.name,
  areaName: area.name,
  transportOptIn: application.transportOptIn,
  transportMonthly: transportRate.monthlyFee,
  siblingClaimed: application.siblingClaimed,
  siblingVerdict: application.siblingVerdict,
  emiratesIdValidTo: application.emiratesIdValidTo,
  photoPath: application.photoPath,
  duplicate,
  ...answerChecks,
  // an answer for a child at Raiz (Y6): what the parent changed, and this year's institution when it is another
  studentId: application.studentId,
  changed: sql<string[] | null>`(select r.changed from re_registration r
    where r.application_id = "application"."id")`.mapWith(reRegistration.changed),
  fromInstitution: sql<string | null>`(select i.name from re_registration r
    join enrolment e on e.id = r.enrolment_id join institution i on i.id = e.institution_id
    where r.application_id = "application"."id" and i.id <> "application"."institution_id")`,
  // what pricing the form needs (`yearTotals`)
  feePlanId: application.feePlanId,
  academicYearId: application.academicYearId,
  gradeId: application.gradeId,
  areaId: application.areaId,
  admissionDate: application.admissionDate,
};

function base() {
  return db()
    .select(row)
    .from(application)
    .innerJoin(institution, eq(institution.id, application.institutionId))
    .innerJoin(grade, eq(grade.id, application.gradeId))
    .innerJoin(area, eq(area.id, application.areaId))
    .leftJoin(
      transportRate,
      and(
        eq(transportRate.institutionId, application.institutionId),
        eq(transportRate.academicYearId, application.academicYearId),
        eq(transportRate.areaId, application.areaId),
      ),
    );
}

export type ApplicationRow = Awaited<ReturnType<typeof listApplications>>[number];

/** The screen list stops at LIST_CAP rows (it says so); `limit: null` (the export) returns every row. */
export const LIST_CAP = 1000;

export async function listApplications(
  user: AuthUser,
  f: Filters,
  opts: {
    oldestFirst?: boolean;
    limit?: number | null;
    /** The dashboard's queue: the forms its counts count, of each institution's current year. */
    currentYear?: boolean;
  } = {},
) {
  const mine = institutionsForAny(user, ["application.review"]);
  const years = opts.currentYear
    ? inYears((await openingYears(mine, today())).map((y) => y.id))
    : await onSubmissions(user, "application.review");
  const q = base()
    .where(where(user, years, f))
    .orderBy(opts.oldestFirst ? asc(application.submittedAt) : desc(application.submittedAt))
    .$dynamic();
  const rows = await (opts.limit === null ? q : q.limit(opts.limit ?? LIST_CAP));
  const t = today();
  return rows.map((r) => ({ ...r, flags: computeFlags(r, t) as Flag[] }));
}

/** The years Submissions can be narrowed to, by name, oldest first. */
export const submissionYears = async (user: AuthUser) =>
  yearNames(await yearsFromOpening(institutionsForAny(user, ["application.review"]), today()));

/** How many forms of `f.year` wait, by admission type: the two tabs of a year. */
export async function waitingByType(user: AuthUser, f: Pick<Filters, "year" | "institutionId">) {
  const out = { new: 0, re_registration: 0 };
  const rows = await db()
    .select({ type: application.admissionType, n: count() })
    .from(application)
    .where(where(user, sql`true`, { year: f.year, institutionId: f.institutionId }))
    .groupBy(application.admissionType);
  for (const r of rows) out[r.type] = r.n;
  return out;
}

/** The counts of no forms at all: what `statusCounts` starts from, and what a dashboard without admissions holds. */
export const noForms = (): Record<string, number> => ({
  all: 0,
  submitted: 0,
  needs_info: 0,
  approved: 0,
  enrolled: 0,
  rejected: 0,
});

export async function statusCounts(
  user: AuthUser,
  f: Filters = {},
  action: Action | readonly Action[] = "application.review",
  /** Which years count; the ones Submissions lists by default. */
  years?: SQL,
) {
  const out = noForms();
  const rows = await db()
    .select({ status: listStatus, n: count() })
    .from(application)
    .where(where(user, years ?? (await onSubmissions(user, action)), { ...f, status: undefined }, action))
    .groupBy(listStatus);
  for (const r of rows) {
    out[r.status] = r.n;
    out.all += r.n;
  }
  return out;
}
