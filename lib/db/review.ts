import { and, asc, desc, eq, getTableColumns, ilike, inArray, like, ne, or, sql } from "drizzle-orm";
import { likePattern, nextAdmissionNo } from "@/lib/applications/admission-no";
import { documentTitle, STATUS_LABEL } from "@/lib/applications/labels";
import { discountLabel } from "@/lib/fees";
import { EMPTY, formatAed, formatDate } from "@/lib/format";
import { OPEN_STATUSES } from "@/lib/workflows/transitions";
import { answerChecks, duplicate, escapeLike, listStatus } from "./applications";
import { db, type Db, type Tx } from "./client";
import {
  academicYear,
  application,
  area,
  changeLog,
  enrolment,
  grade,
  institution,
  program,
  student,
  unlockEvent,
  userProfile,
} from "./schema";

type Exec = Db | Tx;

/** The institution a form belongs to, for authorize(); null for an unknown id. */
export async function institutionOf(id: string): Promise<string | null> {
  const [r] = await db()
    .select({ institutionId: application.institutionId })
    .from(application)
    .where(eq(application.id, id));
  return r?.institutionId ?? null;
}

/** The institution of each form, for authorize() on a bulk action; unknown ids are absent. */
export async function institutionsOf(ids: string[]): Promise<Map<string, string>> {
  const rows = ids.length
    ? await db()
        .select({ id: application.id, institutionId: application.institutionId })
        .from(application)
        .where(inArray(application.id, ids))
    : [];
  return new Map(rows.map((r) => [r.id, r.institutionId]));
}

/** Everything screen 5 shows for one form. Callers authorize first (institutionOf + authorize). */
export async function getReview(id: string) {
  const [r] = await db()
    .select({
      ...getTableColumns(application),
      institutionName: institution.name,
      programName: program.name,
      gradeName: grade.name,
      areaName: area.name,
      yearEnd: academicYear.endDate,
      duplicate,
      ...answerChecks,
      listStatus,
      siblingName: student.fullName,
      siblingNo: student.admissionNo,
    })
    .from(application)
    .innerJoin(institution, eq(institution.id, application.institutionId))
    .innerJoin(program, eq(program.id, application.programId))
    .innerJoin(grade, eq(grade.id, application.gradeId))
    .innerJoin(area, eq(area.id, application.areaId))
    .innerJoin(academicYear, eq(academicYear.id, application.academicYearId))
    .leftJoin(student, eq(student.id, application.siblingStudentId))
    .where(eq(application.id, id));
  if (!r) return null;
  const { siblingName, siblingNo, ...rest } = r;
  return { ...rest, sibling: siblingName && siblingNo ? { fullName: siblingName, admissionNo: siblingNo } : null };
}
export type Review = NonNullable<Awaited<ReturnType<typeof getReview>>>;

/** "Program · grade" choices for the officer: the active grades of the programs this institution runs. */
export function gradeChoices(institutionId: string) {
  return db()
    .select({ id: grade.id, programName: program.name, gradeName: grade.name })
    .from(grade)
    .innerJoin(program, eq(program.id, grade.programId))
    .where(and(eq(grade.institutionId, institutionId), eq(grade.isActive, true), eq(program.isActive, true)))
    .orderBy(asc(program.name), asc(grade.sequence));
}

/** The institution's own areas (ADR-048). */
export function activeAreas(institutionId: string) {
  return db()
    .select({ id: area.id, name: area.name })
    .from(area)
    .where(and(eq(area.institutionId, institutionId), eq(area.isActive, true)))
    .orderBy(asc(area.name));
}

/** "Next free" for an institution and year, in that institution's format (ADR-019): over students and forms of any
 *  status, since one number belongs to one child across both institutions (ADR-015). */
export async function suggestAdmissionNo(
  yearId: string,
  institutionId: string,
  exec: Exec = db(),
): Promise<string | null> {
  const [y] = await exec
    .select({ start: academicYear.startDate })
    .from(academicYear)
    .where(eq(academicYear.id, yearId));
  const [inst] = await exec
    .select({ format: institution.admissionNoFormat, from: institution.admissionNoStart })
    .from(institution)
    .where(eq(institution.id, institutionId));
  const year = Number(y.start.slice(0, 4));
  const pattern = likePattern(inst.format, year);
  const onStudents = await exec
    .select({ n: student.admissionNo })
    .from(student)
    .where(like(student.admissionNo, pattern));
  const onForms = await exec
    .select({ n: application.admissionNo })
    .from(application)
    .where(like(application.admissionNo, pattern));
  return nextAdmissionNo(
    inst.format,
    year,
    inst.from,
    [...onStudents, ...onForms].map((r) => r.n ?? ""),
  );
}

/** The student who holds an admission number, if any: shown beside a re-registration's number (ADR-015). */
export async function numberOwner(no: string) {
  const [s] = await db()
    .select({ fullName: student.fullName, dob: student.dob })
    .from(student)
    .where(eq(student.admissionNo, no));
  return s ?? null;
}

export type NumberConflict = { code: "number_on_student" | "already_enrolled" | "number_taken"; message: string };

/**
 * The admission number hard stop (ADR-015). A new admission may not reuse a student's number; a re-registration may
 * keep its own, unless that student already has an enrolment over the same time, at either institution (the days an
 * enrolment covers: `enrolment_days`, which the database enforces as well); no two open forms share one. The partial unique
 * index enforces the last one in the database as well.
 */
export async function numberConflict(
  exec: Exec,
  f: { no: string; admissionType: "new" | "re_registration"; yearId: string; formId: string },
): Promise<NumberConflict | null> {
  const [s] = await exec.select({ id: student.id }).from(student).where(eq(student.admissionNo, f.no));
  // a child who left this year comes back on their own enrolment, not on a second form (C3)
  const [left] = s
    ? await exec
        .select({ id: enrolment.id })
        .from(enrolment)
        .where(
          and(eq(enrolment.studentId, s.id), eq(enrolment.academicYearId, f.yearId), eq(enrolment.status, "withdrawn")),
        )
    : [];
  const bringBack = "bring them back on the Students page: open the student, Change status, Approved.";
  if (s && f.admissionType === "new")
    return {
      code: "number_on_student",
      message:
        `${f.no} already belongs to a student. A new admission needs a new number.` +
        (left ? ` If this is the same child, who left this year, ${bringBack}` : ""),
    };
  if (left)
    return {
      code: "already_enrolled",
      message: `The student with ${f.no} left this year. To take them in again, ${bringBack}`,
    };
  if (s) {
    const [e] = await exec
      .select({ id: enrolment.id })
      .from(enrolment)
      .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
      .where(
        and(
          eq(enrolment.studentId, s.id),
          or(
            eq(enrolment.academicYearId, f.yearId),
            sql`enrolment_days(${enrolment.status}, ${enrolment.statusEffectiveDate}, ${academicYear.startDate}, ${academicYear.endDate})
              && (select daterange(y.start_date, y.end_date, '[]') from academic_year y where y.id = ${f.yearId})`,
          ),
        ),
      );
    if (e) return { code: "already_enrolled", message: `The student with ${f.no} is already enrolled this year.` };
  }
  const [o] = await exec
    .select({ id: application.id })
    .from(application)
    .where(
      and(
        eq(application.admissionNo, f.no),
        inArray(application.status, [...OPEN_STATUSES]),
        ne(application.id, f.formId),
      ),
    );
  return o ? { code: "number_taken", message: `${f.no} is already on another open form.` } : null;
}

/**
 * Selected from `student`: whether they have a place in a school year of the same name as `yearId`, at either institution
 * (DR-06; Q22). The table is named, since Drizzle prints a bare "id" in a query without joins.
 */
export const placedIn = (yearId: string) => sql<boolean>`exists (
  select 1 from enrolment e join academic_year y on y.id = e.academic_year_id
  where e.student_id = ${student}.id and e.status in ('approved', 'enrolled')
    and y.label = (select label from academic_year where id = ${yearId}))`;

/**
 * Sibling search across all institutions (requirements §2): name, admission number, grade, institution (with its colour) and active,
 * nothing else (data-model §8). Grade and institution come from the student's latest enrolment. With `yearId`, a form's,
 * "active" means a place in that school year; without it, the person's status.
 */
export async function searchSiblings(q: string, yearId?: string) {
  const term = q.trim().slice(0, 80);
  if (term.length < 2) return [];
  const pattern = `%${escapeLike(term)}%`;
  const latest = db()
    .selectDistinctOn([enrolment.studentId], {
      studentId: enrolment.studentId,
      gradeId: enrolment.gradeId,
      institutionId: enrolment.institutionId,
    })
    .from(enrolment)
    .innerJoin(academicYear, eq(academicYear.id, enrolment.academicYearId))
    // a place still held before one given up or ended
    .orderBy(
      enrolment.studentId,
      desc(inArray(enrolment.status, ["approved", "enrolled"])),
      desc(academicYear.startDate),
    )
    .as("latest");
  return db()
    .select({
      fullName: student.fullName,
      admissionNo: student.admissionNo,
      gradeName: grade.name,
      institutionName: institution.name,
      institutionTone: institution.tone,
      active: yearId ? placedIn(yearId) : sql<boolean>`${student.status} = 'active'`,
    })
    .from(student)
    .leftJoin(latest, eq(latest.studentId, student.id))
    .leftJoin(grade, eq(grade.id, latest.gradeId))
    .leftJoin(institution, eq(institution.id, latest.institutionId))
    .where(or(ilike(student.fullName, pattern), ilike(student.admissionNo, pattern)))
    .orderBy(asc(student.fullName))
    .limit(10);
}
export type SiblingHit = Awaited<ReturnType<typeof searchSiblings>>[number];

// ---- Activity log (ADR-004: read from change_log, diff old / new) ----

const LABEL: Record<string, string> = {
  status: "Status",
  admission_type: "Admission type",
  grade_id: "Grade",
  program_id: "Program",
  admission_no: "Admission number",
  admission_date: "Admission date",
  sibling_verdict: "Sibling verdict",
  sibling_student_id: "Sibling",
  needs_info_note: "Info requested",
  rejection_reason: "Rejection reason",
  student_name: "Student name",
  dob: "Date of birth",
  nationality_state: "Nationality & state",
  emirates_id: "Emirates ID",
  emirates_id_valid_to: "Emirates ID valid to",
  whatsapp: "WhatsApp",
  photo_path: "Photo",
  school_country: "Country of school",
  medical_info: "Medical information",
  area_id: "Area",
  transport_opt_in: "Transport",
  pickup_point: "Drop / pickup point",
  claimed_admission_no: "Existing admission number",
  sibling_claimed: "Elder sibling claimed",
  sibling_claim_text: "Elder sibling (parent says)",
};
for (const [p, who] of [
  ["father", "Father's"],
  ["mother", "Mother's"],
] as const)
  for (const [c, l] of [
    ["name", "name"],
    ["profession", "profession"],
    ["mobile", "mobile"],
    ["whatsapp", "WhatsApp"],
    ["email", "email"],
  ])
    LABEL[`${p}_${c}`] = `${who} ${l}`;
const label = (col: string) => LABEL[col] ?? col.charAt(0).toUpperCase() + col.slice(1).replaceAll("_", " ");

/** Shown by the entry itself (who, when) or bookkeeping. */
const HIDDEN = new Set([
  "version",
  "decided_at",
  "reviewed_by",
  "sibling_verified_at",
  "sibling_verified_by",
  "fee_plan_id",
]);

/** How many entries an Activity list shows before "Show full activity" (the owner, 8 Dec 2026). */
export const SHORT_ACTIVITY = 5;

export const REASON_LABEL: Record<string, string> = {
  public_form: "Submitted by the parent",
  manual: "Entered by the office",
  unlock: "Unlocked and changed",
  confirm: "Confirmed by the officer",
  request_info: "Info requested",
  info_received: "Info received",
  reject: "Rejected",
  sibling: "Sibling verdict",
  approve: "Approved",
};

/** The form's lock switches (the unlock action's application sections), as an unlock entry names them. */
const SECTION_LABEL: Record<string, string> = {
  student: "Student",
  father: "Father",
  mother: "Mother",
  school: "Previous school · medical · residence",
  confirm: "Officer confirms",
  fees: "Fees",
  discount: "Discounts",
};

const ENUM_LABEL: Record<string, Record<string, string>> = {
  status: STATUS_LABEL,
  admission_type: { new: "New admission", re_registration: "Re-registration" },
  gender: { girl: "Girl", boy: "Boy" },
  sibling_verdict: { verified: "Verified", not_eligible: "Not eligible" },
};

type Json = Record<string, unknown>;
const off = (d: Json | null) =>
  !d
    ? EMPTY
    : [Number(d.percent) > 0 && `${d.percent}%`, Number(d.flat_amount) > 0 && `AED ${formatAed(Number(d.flat_amount))}`]
        .filter(Boolean)
        .join(" + ") || EMPTY;
const lineValue = (l: Json) => (l.is_removed ? "Removed" : formatAed(Number(l.amount)));
const standard = (l: Json) => (l.standard_amount === null ? EMPTY : formatAed(Number(l.standard_amount)));

/** One fee line or discount change behind the switch, as old → new (before approval a row is the change itself). */
function feeChange(table: string, o: Json | null, n: Json | null) {
  const r = (n ?? o)!;
  if (table === "discount") {
    // a renamed discount prints under its new name: show the names when they differ
    const renamed = o && n && o.name !== n.name;
    const show = (d: Json | null) => (renamed && d ? `${d.name}, ${off(d)}` : off(d));
    return { label: discountLabel(String(r.name)), from: show(o), to: show(n) };
  }
  return { label: String(r.label), from: o ? lineValue(o) : standard(n!), to: n ? lineValue(n) : standard(o!) };
}

/**
 * The form's audit trail, oldest first: the form's own changes with ids turned into names, its fee and discount
 * changes behind the switch, and every letter version (ADR-004: read from change_log, each update as old → new),
 * with every lock switch turned on, saved or not (unlock_event, ADR-021).
 */
export async function activityLog(id: string) {
  const [form] = await db().select({ planId: application.feePlanId }).from(application).where(eq(application.id, id));
  const [enr] = await db().select({ id: enrolment.id }).from(enrolment).where(eq(enrolment.applicationId, id));
  const planId = form?.planId;
  const rows = await db()
    .select({
      at: changeLog.at,
      table: changeLog.tableName,
      action: changeLog.action,
      reason: changeLog.reason,
      old: changeLog.old,
      new: changeLog.new,
      changedColumns: changeLog.changedColumns,
      actorName: userProfile.fullName,
    })
    .from(changeLog)
    .leftJoin(userProfile, eq(userProfile.userId, changeLog.actorUserId))
    .where(
      or(
        and(eq(changeLog.tableName, "application"), eq(changeLog.rowId, id)),
        planId
          ? and(
              inArray(changeLog.tableName, ["fee_plan_line", "discount"]),
              eq(changeLog.reason, "unlock"), // the officer's changes; approval's freeze rewrites rows, changing nothing
              or(
                sql`${changeLog.new} ->> 'fee_plan_id' = ${planId}`,
                sql`${changeLog.old} ->> 'fee_plan_id' = ${planId}`,
              ),
            )
          : undefined,
        enr
          ? and(eq(changeLog.tableName, "document"), sql`${changeLog.new} ->> 'enrolment_id' = ${enr.id}`)
          : undefined,
      ),
    )
    .orderBy(asc(changeLog.at), asc(changeLog.id));

  // masters are small; students only those named in this log
  const names = new Map<string, string>();
  for (const t of [grade, program, area] as const)
    for (const r of await db().select({ id: t.id, name: t.name }).from(t)) names.set(r.id, r.name);
  const studentIds = rows.flatMap((r) =>
    [r.old, r.new].map((v) => (v as Json | null)?.sibling_student_id).filter(Boolean),
  ) as string[];
  if (studentIds.length)
    for (const s of await db()
      .select({ id: student.id, no: student.admissionNo, name: student.fullName })
      .from(student)
      .where(inArray(student.id, studentIds)))
      names.set(s.id, `${s.name} (${s.no})`);

  const show = (col: string, v: unknown): string => {
    if (v === null || v === undefined || v === "") return EMPTY;
    if (typeof v === "boolean") return v ? "Yes" : "No";
    const s = String(v);
    if (ENUM_LABEL[col]?.[s]) return ENUM_LABEL[col][s];
    if (names.has(s)) return names.get(s)!;
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? formatDate(s) : s;
  };

  type Entry = Pick<(typeof rows)[number], "at" | "reason" | "actorName"> & {
    action: (typeof rows)[number]["action"] | null;
    title?: string;
    changes: { label: string; from: string; to: string }[];
  };
  const out: Entry[] = [];
  for (const r of rows) {
    const o = r.old as Json | null;
    const n = r.new as Json | null;
    const base = { at: r.at, action: r.action, reason: r.reason, actorName: r.actorName };
    if (r.table === "document") out.push({ ...base, title: documentTitle(n!.kind, n!.version), changes: [] });
    else if (r.table !== "application") {
      // one save's lines and discount are one entry
      const last = out.at(-1);
      const change = feeChange(r.table, o, n);
      if (change.from === change.to) continue;
      if (last?.title === "Fees changed" && +last.at === +r.at && last.actorName === r.actorName)
        last.changes.push(change);
      else out.push({ ...base, title: "Fees changed", changes: [change] });
    } else {
      const changes =
        r.action === "update"
          ? (r.changedColumns ?? [])
              .filter((c) => !HIDDEN.has(c))
              .map((c) => ({ label: label(c), from: show(c, o?.[c]), to: show(c, n?.[c]) }))
          : [];
      // a save that changed only bookkeeping (version, verified-at) has nothing to show
      if (r.action !== "update" || changes.length) out.push({ ...base, changes });
    }
  }
  const unlocks = await db()
    .select({ at: unlockEvent.at, section: unlockEvent.section, actorName: userProfile.fullName })
    .from(unlockEvent)
    .leftJoin(userProfile, eq(userProfile.userId, unlockEvent.actorUserId))
    .where(and(eq(unlockEvent.record, "application"), eq(unlockEvent.recordId, id)));
  for (const u of unlocks)
    out.push({
      at: u.at,
      action: null,
      reason: null,
      actorName: u.actorName,
      title: `${SECTION_LABEL[u.section] ?? u.section} unlocked`,
      changes: [],
    });
  return out.sort((a, b) => +a.at - +b.at); // stable: change_log's own order stays within one moment
}
