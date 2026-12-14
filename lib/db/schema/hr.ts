import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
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
import { bookAccount, bookItem } from "./books";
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

// ---- Salaries (plan M18, decisions 2 to 6). Amounts are integer fils; a finalized month never changes. ----

export const salaryAdjustmentKind = pgEnum("salary_adjustment_kind", ["bonus", "deduction", "arrear"]);

/** What HR adds to a month that is not finalized yet (H7). An arrear may be minus; a deduction is written as it is said. */
export const salaryAdjustment = pgTable(
  "salary_adjustment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staffMember.id),
    kind: salaryAdjustmentKind("kind").notNull(),
    month: date("month").notNull(),
    fils: integer("fils").notNull(),
    what: text("what").notNull(),
    enteredBy: uuid("entered_by").references(() => userProfile.userId, { onDelete: "set null" }),
    enteredAt: timestamp("entered_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("salary_adjustment_staff_month").on(t.staffId, t.month),
    check("salary_adjustment_month", firstOfMonth(t.month)),
    check("salary_adjustment_fils", sql`${t.fils} <> 0 and (${t.kind} = 'arrear' or ${t.fils} > 0)`),
    check("salary_adjustment_what", notBlank(t.what)),
  ],
);

/** An advance, or a loan over more months (H9). HR adds it, the accountant pays it out, the salary takes it back. */
export const salaryAdvance = pgTable(
  "salary_advance",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staffMember.id),
    fils: integer("fils").notNull(),
    /** Taken back over this many months, from `first_month`. */
    months: smallint("months").notNull(),
    firstMonth: date("first_month").notNull(),
    addedOn: date("added_on").notNull(),
    addedBy: uuid("added_by").references(() => userProfile.userId, { onDelete: "set null" }),
    /** Null: to pay out. Nobody owes it yet, and HR can still remove it. */
    paidOn: date("paid_on"),
    /** When it was added and when it was paid out, to the moment: the bell tells what is new. */
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** What the person owes in the books; null where Accounts had not started on that day. */
    itemId: uuid("item_id").references(() => bookItem.id),
  },
  (t) => [
    index("salary_advance_staff").on(t.staffId),
    check("salary_advance_fils", sql`${t.fils} > 0`),
    check("salary_advance_months", sql`${t.months} between 1 and 24`),
    check("salary_advance_first", firstOfMonth(t.firstMonth)),
    check("salary_advance_item", sql`${t.itemId} is null or ${t.paidOn} is not null`),
  ],
);

export const salaryRunKind = pgEnum("salary_run_kind", ["month", "last"]);

/** A month finalized for an institution (H8), or one person's last salary (H5). Insert-only. */
export const salaryRun = pgTable(
  "salary_run",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    kind: salaryRunKind("kind").notNull(),
    month: date("month").notNull(),
    finalizedOn: date("finalized_on").notNull(),
    finalizedBy: uuid("finalized_by").references(() => userProfile.userId),
    finalizedAt: timestamp("finalized_at", { withTimezone: true }).notNull().defaultNow(),
    /** Salaries to pay, in the books; null where nothing was posted. */
    itemId: uuid("item_id").references(() => bookItem.id),
  },
  (t) => [
    unique("salary_run_id_month").on(t.id, t.month),
    uniqueIndex("salary_run_month")
      .on(t.institutionId, t.month)
      .where(sql`${t.kind} = 'month'`),
    check("salary_run_first", firstOfMonth(t.month)),
  ],
);

/** One person in one run: the columns of H7 in fils, and `snapshot`, what the slip and the sheet print. Insert-only. */
export const salaryLine = pgTable(
  "salary_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id").notNull(),
    month: date("month").notNull(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staffMember.id),
    basic: integer("basic").notNull(),
    allowances: integer("allowances").notNull(),
    leave: integer("leave").notNull(),
    bonus: integer("bonus").notNull(),
    deduction: integer("deduction").notNull(),
    arrears: integer("arrears").notNull(),
    advance: integer("advance").notNull(),
    pay: integer("pay").notNull(),
    net: integer("net").notNull(),
    /** 0 or less: what the next month takes off first. */
    carried: integer("carried").notNull(),
    /** Left out of the bank's file: no ministry person number. */
    byHand: boolean("by_hand").notNull(),
    snapshot: jsonb("snapshot").notNull(),
  },
  (t) => [
    // nobody has two salaries in one month (plan M18, gap 6)
    unique("salary_line_staff_month").on(t.staffId, t.month),
    foreignKey({
      name: "salary_line_run_fk",
      columns: [t.runId, t.month],
      foreignColumns: [salaryRun.id, salaryRun.month],
    }),
    check(
      "salary_line_adds_up",
      sql`${t.basic} + ${t.allowances} + ${t.leave} + ${t.bonus} + ${t.deduction} + ${t.arrears} = ${t.pay} + ${t.carried}
        and ${t.net} = ${t.pay} + ${t.advance} and ${t.pay} >= 0 and ${t.net} >= 0 and ${t.advance} <= 0 and ${t.carried} <= 0
        and (${t.pay} = 0 or ${t.carried} = 0)`,
    ),
  ],
);

/** What a line settled: the days employed in a month (`leave_id` null), or one leave's days in it. Insert-only. */
export const salaryPart = pgTable(
  "salary_part",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    lineId: uuid("line_id")
      .notNull()
      .references(() => salaryLine.id),
    month: date("month").notNull(),
    leaveId: uuid("leave_id").references(() => staffLeave.id),
    fils: integer("fils").notNull(),
  },
  (t) => [index("salary_part_line").on(t.lineId), check("salary_part_month", firstOfMonth(t.month))],
);

/** What a line took back of an advance. Insert-only. */
export const salaryAdvancePart = pgTable(
  "salary_advance_part",
  {
    lineId: uuid("line_id")
      .notNull()
      .references(() => salaryLine.id),
    advanceId: uuid("advance_id")
      .notNull()
      .references(() => salaryAdvance.id),
    fils: integer("fils").notNull(),
  },
  (t) => [primaryKey({ columns: [t.lineId, t.advanceId] }), check("salary_advance_part_fils", sql`${t.fils} > 0`)],
);

/** A run marked Paid: the day, and the accounts the bank file and the rest by hand left from. Insert-only. */
export const salaryPaid = pgTable("salary_paid", {
  runId: uuid("run_id")
    .primaryKey()
    .references(() => salaryRun.id),
  paidOn: date("paid_on").notNull(),
  paidBy: uuid("paid_by").references(() => userProfile.userId),
  paidAt: timestamp("paid_at", { withTimezone: true }).notNull().defaultNow(),
  bankFrom: uuid("bank_from").references(() => bookAccount.id),
  handFrom: uuid("hand_from").references(() => bookAccount.id),
});

/** To fill in, then to finish by HR, then finished for good. */
export const appraisalState = pgEnum("appraisal_state", ["to_fill", "to_finish", "finished"]);

/**
 * A yearly appraisal (H10, §3.11). Who fills it in follows from the person's roles (lib/hr/appraisal) and is never
 * chosen. Finished, it never changes: `snapshot` is what its PDF prints.
 */
export const appraisal = pgTable(
  "appraisal",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staffMember.id),
    /** The first day of the first and of the last month it is about. */
    fromMonth: date("from_month").notNull(),
    toMonth: date("to_month").notNull(),
    state: appraisalState("state").notNull().default("to_fill"),
    startedOn: date("started_on").notNull(),
    startedBy: uuid("started_by").references(() => userProfile.userId, { onDelete: "set null" }),
    /** `Mark[]` (lib/hr/appraisal): each point as it was called when it was marked. */
    marks: jsonb("marks"),
    wentWell: text("went_well"),
    improve: text("improve"),
    filledOn: date("filled_on"),
    filledBy: uuid("filled_by").references(() => userProfile.userId, { onDelete: "set null" }),
    /** HR's note when it was sent back. */
    note: text("note"),
    finishedOn: date("finished_on"),
    finishedBy: uuid("finished_by").references(() => userProfile.userId, { onDelete: "set null" }),
    snapshot: jsonb("snapshot"),
    /** When it last changed hands: started, filled in, sent back or finished. The bell goes by it. */
    movedAt: timestamp("moved_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("appraisal_staff").on(t.staffId),
    check("appraisal_months", sql`${firstOfMonth(t.fromMonth)} and ${firstOfMonth(t.toMonth)} and ${t.fromMonth} <= ${t.toMonth}`), // prettier-ignore
    check(
      "appraisal_filled",
      sql`${t.state} = 'to_fill' or (${t.marks} is not null and ${notBlank(t.wentWell)} and ${notBlank(t.improve)} and ${t.filledOn} is not null)`,
    ),
    check(
      "appraisal_finished",
      sql`(${t.state} = 'finished') = (${t.finishedOn} is not null) and (${t.state} = 'finished') = (${t.snapshot} is not null)`,
    ),
  ],
);

/** A written warning (H11, §3.12). One given by mistake is removed, never deleted. */
export const staffWarning = pgTable(
  "staff_warning",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staffMember.id),
    givenOn: date("given_on").notNull(),
    reason: text("reason").notNull(),
    path: text("path"),
    addedBy: uuid("added_by").references(() => userProfile.userId, { onDelete: "set null" }),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (t) => [
    index("staff_warning_staff").on(t.staffId, t.givenOn),
    check("staff_warning_reason", notBlank(t.reason)),
    check("staff_warning_path", sql`${t.path} ~ '^staff/[0-9a-f-]{36}/[A-Za-z0-9._-]+\\.pdf$'`),
  ],
);

/**
 * What the daily mail has told HR: a person's document or contract, the date on it and the step it had reached (§3.7).
 * A new date starts the steps again.
 */
export const staffExpiryMail = pgTable(
  "staff_expiry_mail",
  {
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staffMember.id),
    /** A `staff_file_kind`, or "contract". */
    paper: text("paper").notNull(),
    endsOn: date("ends_on").notNull(),
    step: text("step").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.staffId, t.paper, t.endsOn, t.step] }),
    check("staff_expiry_mail_step", sql`${t.step} in ('60', '30', 'expired')`),
  ],
);
