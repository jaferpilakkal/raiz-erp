import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { EVERY_MONTH, type TermMonths } from "../../fees/terms";
import { userProfile } from "./access";
import { family } from "./family";
import { area, division, feeType, grade, institution, ownArea, ownGrade, ownYear, termMonthsInOrder } from "./masters";

export const admissionType = pgEnum("admission_type", ["new", "re_registration"]);
export const applicationStatus = pgEnum("application_status", ["submitted", "needs_info", "approved", "rejected"]);
export const applicationSource = pgEnum("application_source", ["public_form", "manual"]);
export const siblingVerdict = pgEnum("sibling_verdict", ["verified", "not_eligible"]);
export const gender = pgEnum("gender", ["girl", "boy"]);
export const studentStatus = pgEnum("student_status", ["active", "withdrawn", "alumni"]);
export const enrolmentStatus = pgEnum("enrolment_status", ["approved", "enrolled", "completed", "withdrawn"]);
export const feeLineKind = pgEnum("fee_line_kind", ["tuition", "fee_type", "transport", "adhoc"]);
/**
 * The four documents of the form and of the student (owner, 7 Dec 2026, ADR-038): each one PDF in the private bucket
 * `documents`, or null. Fresh builders per table.
 */
const documentPaths = () => ({
  emiratesIdDocPath: text("emirates_id_doc_path"),
  sponsorEmiratesIdDocPath: text("sponsor_emirates_id_doc_path"),
  passportDocPath: text("passport_doc_path"),
  otherDocPath: text("other_doc_path"),
});

export const lineBasis = pgEnum("line_basis", ["one_time", "monthly", "termly"]);
export const discountKind = pgEnum("discount_kind", ["sibling", "officer"]);

/** Upper-cased and trimmed, so case or spaces cannot slip a second copy of a number past a unique index (ADR-015). */
const normalised = (c: AnyPgColumn) => sql`${c} = upper(btrim(${c}))`;

/**
 * One student's own fee list for one year (ADR-006). Until `frozen_at` its lines are only the officer's deviations
 * (structure ⊕ lines, computed on read); approval writes every line with its standard amount and sets `frozen_at`.
 * `version` guards the fee and discount lock-switch saves.
 */
export const feePlan = pgTable(
  "fee_plan",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    academicYearId: uuid("academic_year_id").notNull(),
    gradeId: uuid("grade_id").notNull(),
    admissionType: admissionType("admission_type").notNull(),
    frozenAt: timestamp("frozen_at", { withTimezone: true }),
    /**
     * The year as it was at approval (ADR-050): the first day its lines' months count from, and its terms' billed
     * months. The plan keeps them, so a year that changes later never moves an approved child's fees.
     */
    monthsFrom: date("months_from"),
    termMonths: integer("term_months").array().$type<TermMonths>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    ownYear("fee_plan", t),
    foreignKey({
      name: "fee_plan_grade_fk",
      columns: [t.gradeId, t.institutionId],
      foreignColumns: [grade.id, grade.institutionId],
    }),
    // let a form name (plan, institution, year) together, and an enrolment its grade as well
    unique("fee_plan_id_institution_year").on(t.id, t.institutionId, t.academicYearId),
    unique("fee_plan_id_institution_year_grade").on(t.id, t.institutionId, t.academicYearId, t.gradeId),
    check(
      "fee_plan_frozen_year",
      sql`${t.frozenAt} is null or (${t.monthsFrom} is not null and ${termMonthsInOrder(t.termMonths)})`,
    ),
  ],
);

export const feePlanLine = pgTable(
  "fee_plan_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    feePlanId: uuid("fee_plan_id")
      .notNull()
      .references(() => feePlan.id, { onDelete: "cascade" }),
    kind: feeLineKind("kind").notNull(),
    feeTypeId: uuid("fee_type_id").references(() => feeType.id),
    areaId: uuid("area_id").references(() => area.id),
    /** What the letter prints. */
    label: text("label").notNull(),
    chargeBasis: lineBasis("charge_basis").notNull(),
    /** Per month for monthly lines; annual before discounts for tuition. */
    amount: integer("amount").notNull(),
    /** What the structure said; null for one-off lines. */
    standardAmount: integer("standard_amount"),
    isOverridden: boolean("is_overridden").notNull().default(false),
    isRemoved: boolean("is_removed").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    /** The months charged, counted from the plan's own year once frozen (`monthsFrom`), else the institution's. */
    monthMask: integer("month_mask").notNull().default(EVERY_MONTH),
    /** The months the child's withdrawal took off this line, charged again from the month they come back (C3); else null. */
    untickedMask: integer("unticked_mask"),
    /** Transport only: the months skipped from this area's line, billed on it again when they are put back (stage 3). */
    skippedMask: integer("skipped_mask").notNull().default(0),
    /** The term a one-time line falls in; null for every other basis. */
    term: smallint("term"),
    /**
     * A month's own figure for this student (owner, 7 Dec 2026, ADR-038): a slot per month in month_mask's bit order,
     * each null (the usual figure) or whole dirhams; null when no month has one. Written only on a frozen plan (F2).
     */
    monthAmounts: integer("month_amounts").array().$type<(number | null)[]>(),
  },
  (t) => [
    uniqueIndex("fee_plan_line_fee_type")
      .on(t.feePlanId, t.feeTypeId)
      .where(sql`${t.feeTypeId} is not null`),
    uniqueIndex("fee_plan_line_one_per_kind")
      .on(t.feePlanId, t.kind)
      .where(sql`${t.kind} = 'tuition'`),
    uniqueIndex("fee_plan_line_transport_area")
      .on(t.feePlanId, t.areaId)
      .where(sql`${t.kind} = 'transport'`),
    check("fee_plan_line_month_mask", sql`${t.monthMask} >= 0`),
    check("fee_plan_line_skipped", sql`${t.skippedMask} >= 0 and (${t.skippedMask} = 0 or ${t.kind} = 'transport')`),
    check("fee_plan_line_term", sql`${t.term} between 1 and 3`),
    check(
      "fee_plan_line_month_amounts",
      sql`${t.monthAmounts} is null or (array_ndims(${t.monthAmounts}) = 1 and cardinality(${t.monthAmounts}) between 1 and 31 and 0 <= all(${t.monthAmounts}))`,
    ),
    check("fee_plan_line_term_basis", sql`(${t.chargeBasis} = 'one_time') = (${t.term} is not null)`),
    check("fee_plan_line_tuition_kept", sql`${t.kind} <> 'tuition' or not ${t.isRemoved}`),
    check("fee_plan_line_amounts", sql`${t.amount} >= 0 and coalesce(${t.standardAmount}, 0) >= 0`),
    check("fee_plan_line_fee_type", sql`(${t.kind} = 'fee_type') = (${t.feeTypeId} is not null)`),
    check("fee_plan_line_termly", sql`(${t.kind} = 'tuition') = (${t.chargeBasis} = 'termly')`),
    check("fee_plan_line_area", sql`(${t.kind} = 'transport') = (${t.areaId} is not null)`),
    check("fee_plan_line_standard", sql`(${t.kind} = 'adhoc') = (${t.standardAmount} is null)`),
  ],
);

/** Discounts reduce tuition only (requirements §4.6). The sibling row follows the officer's verdict. */
export const discount = pgTable(
  "discount",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    feePlanId: uuid("fee_plan_id")
      .notNull()
      .references(() => feePlan.id, { onDelete: "cascade" }),
    kind: discountKind("kind").notNull(),
    name: text("name").notNull(),
    percent: integer("percent").notNull().default(0),
    flatAmount: integer("flat_amount").notNull().default(0),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => userProfile.userId),
  },
  (t) => [
    uniqueIndex("discount_one_sibling")
      .on(t.feePlanId)
      .where(sql`${t.kind} = 'sibling'`),
    check("discount_percent", sql`${t.percent} between 0 and 100`),
    check("discount_flat", sql`${t.flatAmount} >= 0`),
  ],
);

/**
 * A person, with one admission number for life (data-model §3). The person columns are copied from the approved form
 * (lib/applications/to-student.ts); pupils carried over from before the system have only the M4 columns.
 */
export const student = pgTable(
  "student",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    admissionNo: text("admission_no").notNull().unique(),
    fullName: text("full_name").notNull(),
    dob: date("dob").notNull(),
    gender: gender("gender").notNull(),
    status: studentStatus("status").notNull().default("active"),
    statusOn: date("status_on"), // the day the status last changed; null while it never has (DR-71)
    nationalityState: text("nationality_state"),
    emiratesId: text("emirates_id"),
    emiratesIdValidTo: date("emirates_id_valid_to"),
    mobile: text("mobile"),
    whatsapp: text("whatsapp"),
    photoPath: text("photo_path"),
    ...documentPaths(),
    previousSchool: text("previous_school"),
    completedClass: text("completed_class"),
    schoolCountry: text("school_country"),
    curriculum: text("curriculum"),
    /** Health (stage 2, decision 10): the form's one "Medical information" becomes Conditions; the office sorts the rest. */
    healthConditions: text("health_conditions"),
    healthAllergies: text("health_allergies"),
    healthMedication: text("health_medication"),
    healthNotes: text("health_notes"),
    familyId: uuid("family_id")
      .notNull()
      .references(() => family.id),
    createdFromApplicationId: uuid("created_from_application_id").references((): AnyPgColumn => application.id),
    version: integer("version").notNull().default(1),
  },
  (t) => [check("student_admission_no_normalised", normalised(t.admissionNo)), index("student_family").on(t.familyId)],
);

/** What Transportation still has to look at for a child's year (stage 3, gaps 7 and 9). */
export const transportCheck = pgEnum("transport_check", ["address", "next_year"]);

/** One academic year of a student: grade, institution, status, own fee plan, and from allocation the division (M7). */
export const enrolment = pgTable(
  "enrolment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => student.id),
    academicYearId: uuid("academic_year_id").notNull(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    programId: uuid("program_id").notNull(),
    gradeId: uuid("grade_id").notNull(),
    status: enrolmentStatus("status").notNull().default("approved"),
    /** Null for enrolments made without a form (carried-over pupils, later promotion). */
    applicationId: uuid("application_id").unique(),
    admissionType: admissionType("admission_type"),
    admissionDate: date("admission_date"),
    /** The year's area (DR-07): approving next year's form never moves this year's card or bus. One of the institution's own. */
    areaId: uuid("area_id"),
    transportOptIn: boolean("transport_opt_in").notNull().default(false),
    /** The last day of transport after a stop; null while it runs to the year's end. */
    transportUntil: date("transport_until"),
    pickupPoint: text("pickup_point"),
    /**
     * The pick-up pin the parent placed on the map, and who verified it (stage 3, task 7.1). A new area or pick-up point
     * takes the verification off, whoever writes it (hand-written trigger `enrolment_pin_unverify`).
     */
    pinLat: doublePrecision("pin_lat"),
    pinLng: doublePrecision("pin_lng"),
    pinPlacedAt: timestamp("pin_placed_at", { withTimezone: true }),
    pinVerifiedAt: timestamp("pin_verified_at", { withTimezone: true }),
    pinVerifiedBy: uuid("pin_verified_by").references(() => userProfile.userId),
    /** Under Needs action in Transportation, from this day, until the coordinator saves Change area. */
    transportCheck: transportCheck("transport_check"),
    transportCheckOn: date("transport_check_on"),
    feePlanId: uuid("fee_plan_id")
      .notNull()
      .unique()
      .references(() => feePlan.id),
    approvedBy: uuid("approved_by").references(() => userProfile.userId),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    /** Null until allocation (allocateDivision). */
    divisionId: uuid("division_id"),
    allocatedBy: uuid("allocated_by").references(() => userProfile.userId),
    allocatedAt: timestamp("allocated_at", { withTimezone: true }),
    /** Change status (screen 12): why and from when; a Withdrawn enrolment always has both. */
    statusReason: text("status_reason"),
    statusEffectiveDate: date("status_effective_date"),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    ownYear("enrolment", t),
    ownArea("enrolment", t),
    check("enrolment_transport_area", sql`not ${t.transportOptIn} or ${t.areaId} is not null`),
    check("enrolment_transport_check", sql`(${t.transportCheck} is null) = (${t.transportCheckOn} is null)`),
    check("enrolment_transport_until", sql`${t.transportUntil} is null or ${t.transportOptIn}`),
    check("enrolment_pin", sql`num_nonnulls(${t.pinLat}, ${t.pinLng}, ${t.pinPlacedAt}) in (0, 3)`),
    check("enrolment_pin_range", sql`${t.pinLat} between -90 and 90 and ${t.pinLng} between -180 and 180`),
    check(
      "enrolment_pin_verified",
      sql`num_nonnulls(${t.pinVerifiedAt}, ${t.pinVerifiedBy}) in (0, 2) and (${t.pinVerifiedAt} is null or ${t.pinLat} is not null)`,
    ),
    unique("enrolment_student_year").on(t.studentId, t.academicYearId),
    unique("enrolment_id_institution_year").on(t.id, t.institutionId, t.academicYearId),
    check("enrolment_withdrawn_reason", sql`${t.status} <> 'withdrawn' or ${t.statusReason} is not null`),
    check(
      "enrolment_status_dated",
      sql`${t.status} not in ('completed', 'withdrawn') or ${t.statusEffectiveDate} is not null`,
    ),
    // a student sits only in a division of their own institution, year and grade (data-model §5.4)
    foreignKey({
      name: "enrolment_division_fk",
      columns: [t.divisionId, t.institutionId, t.academicYearId, t.gradeId],
      foreignColumns: [division.id, division.institutionId, division.academicYearId, division.gradeId],
    }),
    index("enrolment_division").on(t.divisionId),
    ownGrade("enrolment", t),
    // the enrolment's own plan is for its own institution, year and grade; checked when the save ends (hand-written:
    // deferred), since a grade correction moves both (lib/workflows/correct.ts)
    foreignKey({
      name: "enrolment_fee_plan_fk",
      columns: [t.feePlanId, t.institutionId, t.academicYearId, t.gradeId],
      foreignColumns: [feePlan.id, feePlan.institutionId, feePlan.academicYearId, feePlan.gradeId],
    }),
    // and its form was for the same institution and year
    foreignKey({
      name: "enrolment_application_fk",
      columns: [t.applicationId, t.institutionId, t.academicYearId],
      foreignColumns: [application.id, application.institutionId, application.academicYearId],
    }),
  ],
);

/** One submitted admission form (docs/data-model.md §3). The form snapshot is complete; officer columns are partial. */
export const application = pgTable(
  "application",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** What the parent is shown on the confirmation page; random, not a counter. */
    reference: text("reference").notNull().unique(),
    academicYearId: uuid("academic_year_id").notNull(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    programId: uuid("program_id").notNull(),
    gradeId: uuid("grade_id").notNull(),
    admissionType: admissionType("admission_type").notNull(),
    /** The child it re-registers (stage 5, Y0); null for a form filled in whole. */
    studentId: uuid("student_id").references(() => student.id),
    status: applicationStatus("status").notNull().default("submitted"),
    source: applicationSource("source").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
    submittedByUserId: uuid("submitted_by_user_id").references(() => userProfile.userId),

    studentName: text("student_name").notNull(),
    dob: date("dob").notNull(),
    gender: gender("gender").notNull(),
    nationalityState: text("nationality_state").notNull(),
    emiratesId: text("emirates_id"),
    emiratesIdValidTo: date("emirates_id_valid_to"),
    email: text("email").notNull(),
    mobile: text("mobile").notNull(),
    whatsapp: text("whatsapp"),
    photoPath: text("photo_path"),
    ...documentPaths(),

    fatherName: text("father_name"),
    fatherProfession: text("father_profession"),
    fatherMobile: text("father_mobile"),
    fatherWhatsapp: text("father_whatsapp"),
    fatherEmail: text("father_email"),
    motherName: text("mother_name"),
    motherProfession: text("mother_profession"),
    motherMobile: text("mother_mobile"),
    motherWhatsapp: text("mother_whatsapp"),
    motherEmail: text("mother_email"),

    /** Asked on every form but a child's re-registration (`studentId`). */
    previousSchool: text("previous_school"),
    completedClass: text("completed_class"),
    schoolCountry: text("school_country"),
    curriculum: text("curriculum"),
    medicalInfo: text("medical_info").notNull(),
    /** Asked apart only when a child is re-registered (Y4), where `medicalInfo` is the Conditions; else null. */
    healthAllergies: text("health_allergies"),
    healthMedication: text("health_medication"),

    areaId: uuid("area_id").notNull(),
    villaDetails: text("villa_details").notNull(),
    transportOptIn: boolean("transport_opt_in").notNull(),
    pickupPoint: text("pickup_point"),

    claimedAdmissionNo: text("claimed_admission_no"),
    siblingClaimed: boolean("sibling_claimed").notNull(),
    siblingClaimText: text("sibling_claim_text"),

    // officer columns (M4, M5)
    admissionNo: text("admission_no"),
    admissionDate: date("admission_date"),
    siblingVerdict: siblingVerdict("sibling_verdict"),
    siblingStudentId: uuid("sibling_student_id").references(() => student.id),
    siblingVerifiedBy: uuid("sibling_verified_by").references(() => userProfile.userId),
    siblingVerifiedAt: timestamp("sibling_verified_at", { withTimezone: true }),
    /** Created by the first fee, discount or sibling change; until then the plan is the structure itself. */
    feePlanId: uuid("fee_plan_id").unique(),
    needsInfoNote: text("needs_info_note"),
    rejectionReason: text("rejection_reason"),
    reviewedBy: uuid("reviewed_by").references(() => userProfile.userId),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    ownYear("application", t),
    ownGrade("application", t),
    ownArea("application", t),
    // an open form's own plan is for its own institution and year
    foreignKey({
      name: "application_fee_plan_fk",
      columns: [t.feePlanId, t.institutionId, t.academicYearId],
      foreignColumns: [feePlan.id, feePlan.institutionId, feePlan.academicYearId],
    }),
    unique("application_id_institution_year").on(t.id, t.institutionId, t.academicYearId),
    uniqueIndex("application_open_admission_no")
      .on(t.admissionNo)
      .where(sql`${t.status} in ('submitted', 'needs_info')`),
    // one waiting re-registration for a child and a year
    uniqueIndex("application_open_rereg")
      .on(t.studentId, t.academicYearId)
      .where(sql`${t.status} in ('submitted', 'needs_info')`),
    check(
      "application_previous_school",
      sql`${t.studentId} is not null or num_nonnulls(${t.previousSchool}, ${t.completedClass}) = 2`,
    ),
    index("application_inst_status_submitted").on(t.institutionId, t.status, t.submittedAt),
    index("application_name_dob").on(sql`lower(trim(${t.studentName}))`, t.dob),
    check("application_admission_no_normalised", normalised(t.admissionNo)),
    // the form asks for one parent's name; a lock-switch save must not clear both (M4)
    check("application_parent_named", sql`${t.fatherName} is not null or ${t.motherName} is not null`),
  ],
);

/** Fixed-window counters for the public form (ADR-011). Not audited: it is operational noise, not business data. */
export const rateLimit = pgTable(
  "rate_limit",
  {
    key: text("key").primaryKey(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
    hits: integer("hits").notNull(),
  },
  // every call clears the counters older than a day: without it that is a scan of the whole table (stage 3 PR 8 review)
  (t) => [index("rate_limit_window_start").on(t.windowStart)],
);
