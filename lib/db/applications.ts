import { and, asc, count, desc, eq, ilike, inArray, isNull, min, or, sql, type SQL } from "drizzle-orm";
import { computeFlags, type Flag } from "@/lib/applications/flags";
import { institutionsForAny, type Action, type AuthUser } from "@/lib/authz";
import { env } from "@/lib/env";
import { db } from "./client";
import type { ApplicationStatus, EnrolmentStatus } from "@/lib/workflows/transitions";
import { academicYear, application, area, grade, institution, transportRate } from "./schema";

export const STATUS_TABS = ["all", "submitted", "needs_info", "approved", "enrolled", "rejected"] as const;
export type StatusTab = (typeof STATUS_TABS)[number];
export const SIBLING_FILTERS = ["any", "none", "claimed", "verified", "not_eligible"] as const;
export type Filters = {
  status?: StatusTab;
  institutionId?: string;
  type?: "new" | "re_registration";
  sibling?: (typeof SIBLING_FILTERS)[number];
  q?: string;
};

/** Calendar date in the display timezone (Asia/Dubai), YYYY-MM-DD. */
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: env().APP_TIMEZONE });

export async function currentYear() {
  const [y] = await db()
    .select({ id: academicYear.id, label: academicYear.label })
    .from(academicYear)
    .where(eq(academicYear.isCurrent, true));
  return y ?? null;
}

/** The dashboard counts what the user reviews and what they allocate: each institution counts if either grant is there. */
export const DASHBOARD_ACTIONS: readonly Action[] = ["application.review", "enrolment.allocate"];
/** The institutions the dashboard offers: those, and where the user reads fees, since the fee cards count there too. */
export const DASHBOARD_SCOPE: readonly Action[] = [...DASHBOARD_ACTIONS, "fee.read"];

/** THE scope rule for every application list: super admin all, everyone else only where their grant has the action. */
function scopeOf(user: AuthUser, action: Action | readonly Action[]): SQL {
  const ids = institutionsForAny(user, Array.isArray(action) ? action : [action as Action]);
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

function where(
  user: AuthUser,
  yearId: string,
  f: Filters,
  action: Action | readonly Action[] = "application.review",
): SQL {
  const c: (SQL | undefined)[] = [scopeOf(user, action), eq(application.academicYearId, yearId)];
  if (f.institutionId) c.push(eq(application.institutionId, f.institutionId));
  if (f.type) c.push(eq(application.admissionType, f.type));
  if (f.status && f.status !== "all") c.push(sql`${listStatus} = ${f.status}`);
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

/** Same name + date of birth on another form this year, any institution (requirements §6 Q15). */
export const duplicate = sql<boolean>`exists (
  select 1 from application b where b.id <> ${application.id} and b.academic_year_id = ${application.academicYearId}
  and b.dob = ${application.dob} and lower(trim(b.student_name)) = lower(trim(${application.studentName})))`;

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
  opts: { oldestFirst?: boolean; limit?: number | null } = {},
) {
  const year = await currentYear();
  if (!year) return [];
  const q = base()
    .where(where(user, year.id, f))
    .orderBy(opts.oldestFirst ? asc(application.submittedAt) : desc(application.submittedAt))
    .$dynamic();
  const rows = await (opts.limit === null ? q : q.limit(opts.limit ?? LIST_CAP));
  const t = today();
  return rows.map((r) => ({ ...r, flags: computeFlags(r, t) as Flag[] }));
}

export async function statusCounts(
  user: AuthUser,
  f: Filters = {},
  action: Action | readonly Action[] = "application.review",
) {
  const year = await currentYear();
  const out: Record<string, number> = { all: 0, submitted: 0, needs_info: 0, approved: 0, enrolled: 0, rejected: 0 };
  if (!year) return out;
  const rows = await db()
    .select({ status: listStatus, n: count() })
    .from(application)
    .where(where(user, year.id, { ...f, status: undefined }, action))
    .groupBy(listStatus);
  for (const r of rows) {
    out[r.status] = r.n;
    out.all += r.n;
  }
  return out;
}

/** Counters for screen 2. Everything goes through the same scope as the lists; the institution filter narrows it. */
export async function dashboardData(user: AuthUser, f: Pick<Filters, "institutionId"> = {}) {
  const year = await currentYear();
  if (!year) return null;
  const action = DASHBOARD_ACTIONS;
  const w = where(user, year.id, f, action);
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
  const oldestDays = oldest?.at ? Math.floor((Date.now() - oldest.at.getTime()) / 86_400_000) : null;
  return {
    year: year.label,
    yearId: year.id,
    counts: await statusCounts(user, f, action),
    oldestDays,
    intake,
    perInstitution,
  };
}
