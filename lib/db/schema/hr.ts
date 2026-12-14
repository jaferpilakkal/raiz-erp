import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { userProfile } from "./access";
import { bookAccount } from "./books";
import { institution } from "./masters";

// ---- M18, the HR portal (plan M18, ADR-046) ----

const notBlank = (col: AnyPgColumn) => sql`nullif(trim(${col}), '') is not null`;
const firstOfMonth = (col: AnyPgColumn) => sql`extract(day from ${col}) = 1`;

export const hrListKind = pgEnum("hr_list_kind", [
  "job_title",
  "department",
  "allowance",
  "appraisal_teacher",
  "appraisal_other",
]);

/** HR's short lists (H13), per institution. One already used is switched off, never deleted. */
export const hrListItem = pgTable(
  "hr_list_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id, { onDelete: "cascade" }),
    kind: hrListKind("kind").notNull(),
    name: text("name").notNull(),
    sort: smallint("sort").notNull().default(1000),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [
    unique("hr_list_item_id_institution").on(t.id, t.institutionId),
    uniqueIndex("hr_list_item_name").on(t.institutionId, t.kind, sql`lower(${t.name})`),
    check("hr_list_item_named", notBlank(t.name)),
  ],
);

export const staffGender = pgEnum("staff_gender", ["female", "male"]);
export const contractType = pgEnum("contract_type", ["full_time", "part_time", "temporary"]);
export const leavingReason = pgEnum("leaving_reason", ["resigned", "contract_ended", "terminated"]);

/**
 * One person employed by one institution, with a login or without (ADR-046). A row without `joined_on` is only a name:
 * a class teacher typed in Masters before HR, or a login's owner the books knew. It is in no salary until it is complete.
 */
export const staffMember = pgTable(
  "staff_member",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    fullName: text("full_name").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    /** Their login, if they have one. */
    userId: uuid("user_id")
      .unique()
      .references(() => userProfile.userId, { onDelete: "set null" }),
    /** Needed for a login; the slip goes there too. */
    email: text("email"),
    dob: date("dob"),
    gender: staffGender("gender"),
    nationality: text("nationality"),
    mobile: text("mobile"),
    emergencyMobile: text("emergency_mobile"),
    photoPath: text("photo_path"),
    jobTitleId: uuid("job_title_id"),
    departmentId: uuid("department_id"),
    joinedOn: date("joined_on"),
    contractType: contractType("contract_type"),
    probationEnds: date("probation_ends"),
    contractEnds: date("contract_ends"),
    /** The labour ministry's person number, 14 digits; without it the person is paid by hand. */
    ministryNo: text("ministry_no"),
    bank: text("bank"),
    iban: text("iban"),
    /** The last working day. The login is refused from the day after it. */
    lastDay: date("last_day"),
    leavingReason: leavingReason("leaving_reason"),
  },
  (t) => [
    unique("staff_member_id_institution").on(t.id, t.institutionId),
    uniqueIndex("staff_member_email").on(sql`lower(${t.email})`),
    foreignKey({
      name: "staff_member_job_title_fk",
      columns: [t.jobTitleId, t.institutionId],
      foreignColumns: [hrListItem.id, hrListItem.institutionId],
    }),
    foreignKey({
      name: "staff_member_department_fk",
      columns: [t.departmentId, t.institutionId],
      foreignColumns: [hrListItem.id, hrListItem.institutionId],
    }),
    check(
      "staff_member_complete",
      sql`${t.joinedOn} is null or (${t.dob} is not null and ${t.gender} is not null and ${notBlank(t.nationality)}
        and ${notBlank(t.mobile)} and ${notBlank(t.emergencyMobile)} and ${t.jobTitleId} is not null
        and ${t.departmentId} is not null and ${notBlank(t.bank)} and ${t.iban} is not null)`,
    ),
    check("staff_member_iban", sql`${t.iban} ~ '^AE[0-9]{21}$'`),
    check("staff_member_ministry_no", sql`${t.ministryNo} ~ '^[0-9]{14}$'`),
    check("staff_member_email_trimmed", sql`${t.email} = trim(${t.email}) and ${t.email} <> ''`),
    check("staff_member_photo", sql`${t.photoPath} ~ '^staff/[0-9a-f-]{36}/[A-Za-z0-9._-]+\\.jpg$'`),
    check(
      "staff_member_left",
      sql`(${t.lastDay} is null) = (${t.leavingReason} is null) and (${t.lastDay} is null or ${t.lastDay} >= ${t.joinedOn})`,
    ),
  ],
);

/** A salary "from" a month, in whole dirhams (§3.3): a raise is a new row, and a month keeps the one it was paid on. */
export const staffSalary = pgTable(
  "staff_salary",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staffMember.id),
    /** The first day of the month it starts in. */
    fromMonth: date("from_month").notNull(),
    basic: integer("basic").notNull(),
  },
  (t) => [
    unique("staff_salary_staff_month").on(t.staffId, t.fromMonth),
    check("staff_salary_month", firstOfMonth(t.fromMonth)),
    check("staff_salary_basic", sql`${t.basic} >= 0`),
  ],
);

export const staffSalaryAllowance = pgTable(
  "staff_salary_allowance",
  {
    salaryId: uuid("salary_id")
      .notNull()
      .references(() => staffSalary.id, { onDelete: "cascade" }),
    allowanceId: uuid("allowance_id")
      .notNull()
      .references(() => hrListItem.id),
    amount: integer("amount").notNull(),
  },
  (t) => [primaryKey({ columns: [t.salaryId, t.allowanceId] }), check("staff_salary_allowance_amount", sql`${t.amount} >= 0`)], // prettier-ignore
);

export const staffFileKind = pgEnum("staff_file_kind", [
  "emirates_id",
  "passport",
  "visa",
  "work_permit",
  "spouse_emirates_id",
]);

/** A person's own documents (H3), one row each; a renewed one replaces what is here, the log keeps the old. */
export const staffFile = pgTable(
  "staff_file",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staffMember.id),
    kind: staffFileKind("kind").notNull(),
    number: text("number"),
    expiresOn: date("expires_on"),
    path: text("path"),
  },
  (t) => [
    unique("staff_file_staff_kind").on(t.staffId, t.kind),
    check("staff_file_has", sql`${t.number} is not null or ${t.expiresOn} is not null or ${t.path} is not null`),
    check("staff_file_path", sql`${t.path} ~ '^staff/[0-9a-f-]{36}/[A-Za-z0-9._-]+\\.pdf$'`),
  ],
);

/**
 * One row once today's logins are joined to their staff records (H13, checked once by the Super Admin). From then on the
 * database refuses a role for a login without a record.
 */
export const hrStart = pgTable(
  "hr_start",
  {
    one: boolean("one").primaryKey().default(true),
    confirmedBy: uuid("confirmed_by").references(() => userProfile.userId, { onDelete: "set null" }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("hr_start_one", sql`${t.one}`)],
);

/** What the bank's salary file needs of an institution (H13). */
export const hrSetting = pgTable(
  "hr_setting",
  {
    institutionId: uuid("institution_id")
      .primaryKey()
      .references(() => institution.id, { onDelete: "cascade" }),
    /** The labour ministry's number of the employer. */
    employerNo: text("employer_no"),
    paysFromId: uuid("pays_from_id"),
    routingCode: text("routing_code"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "hr_setting_pays_from_fk",
      columns: [t.paysFromId, t.institutionId],
      foreignColumns: [bookAccount.id, bookAccount.institutionId],
    }),
    check("hr_setting_employer_no", sql`${t.employerNo} ~ '^[0-9]{13}$'`),
    check("hr_setting_routing_code", sql`${t.routingCode} ~ '^[0-9]{9}$'`),
  ],
);

/** A holiday of one institution (H13): its days are never leave. Saturday and Sunday are a rule (lib/hr/days), not rows. */
export const holiday = pgTable(
  "holiday",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id, { onDelete: "cascade" }),
    fromDate: date("from_date").notNull(),
    toDate: date("to_date").notNull(),
    name: text("name").notNull(),
  },
  (t) => [
    index("holiday_institution").on(t.institutionId, t.fromDate),
    check("holiday_dates", sql`${t.fromDate} <= ${t.toDate}`),
    check("holiday_named", notBlank(t.name)),
  ],
);

export const leaveDecision = pgEnum("leave_decision", ["paid_medical", "paid_special", "unpaid"]);
export const unpaidFrom = pgEnum("unpaid_from", ["total", "allowances", "basic"]);

/**
 * A person's leave (H6, §1.4), entered by whoever heard of it and verified by HR. One nobody verified when the month is
 * finalized counts as unpaid, off basic. One entered by mistake is removed, never deleted.
 */
export const staffLeave = pgTable(
  "staff_leave",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staffMember.id),
    fromDate: date("from_date").notNull(),
    toDate: date("to_date").notNull(),
    halfDay: boolean("half_day").notNull().default(false),
    /** A teacher's: the coordinator names an acting class teacher (Teachers portal). */
    longLeave: boolean("long_leave").notNull().default(false),
    enteredBy: uuid("entered_by").references(() => userProfile.userId, { onDelete: "set null" }),
    enteredAt: timestamp("entered_at", { withTimezone: true }).notNull().defaultNow(),
    /** Null: to verify. */
    decision: leaveDecision("decision"),
    unpaidFrom: unpaidFrom("unpaid_from"),
    reason: text("reason"),
    verifiedBy: uuid("verified_by").references(() => userProfile.userId, { onDelete: "set null" }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (t) => [
    index("staff_leave_staff").on(t.staffId, t.fromDate),
    check("staff_leave_dates", sql`${t.fromDate} <= ${t.toDate}`),
    check("staff_leave_half", sql`not ${t.halfDay} or (${t.fromDate} = ${t.toDate} and not ${t.longLeave})`),
    check("staff_leave_verified", sql`(${t.decision} is null) = (${t.verifiedAt} is null)`),
    check("staff_leave_unpaid", sql`(${t.decision} is not distinct from 'unpaid') = (${t.unpaidFrom} is not null)`),
    check("staff_leave_reason", sql`(${t.decision} is not distinct from 'paid_special') = (${notBlank(t.reason)})`),
  ],
);
