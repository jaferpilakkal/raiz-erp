import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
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
import { EVERY_MONTH, type TermMonths } from "../../fees/terms";
import { staffMember } from "./hr";

/**
 * The billed months of Terms 1, 2 and 3, each a mask counted from the calendar month of the year's first day (bit 0;
 * lib/fees/terms.ts, ADR-050): every term has a month, and no term's month comes before an earlier term's.
 */
export const termMonthsInOrder = (c: AnyPgColumn) =>
  sql`coalesce(cardinality(${c}) = 3 and ${c}[1] > 0 and ${c}[2] > 0 and ${c}[3] > 0 and ${c}[1] < (${c}[2] & -${c}[2]) and ${c}[2] < (${c}[3] & -${c}[3]), false)`;

/**
 * An institution's own year, any first and last day (ADR-048). Which one is current is worked out from the dates
 * (lib/years.ts), never stored. Hand-written in the migration: one institution's years never overlap
 * (`academic_year_no_overlap`), and neither do one child's enrolments (`enrolment_no_overlap`).
 */
export const academicYear = pgTable(
  "academic_year",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references((): AnyPgColumn => institution.id),
    label: text("label").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    /** Offered on the parent form (screen 3). */
    openOnForm: boolean("open_on_form").notNull().default(false),
    /** Re-registration for this year (Y1): the first and the last day this institution asks its parents. */
    reregOpens: date("rereg_opens"),
    reregCloses: date("rereg_closes"),
    /** When the first day was done: the year ticked open to the parent form and the parents asked, once. */
    reregOpenedAt: timestamp("rereg_opened_at", { withTimezone: true }),
    /** When the night after its last day completed it, once (Y9): its places are over, and who leaves has left. */
    closedAt: timestamp("closed_at", { withTimezone: true }),
    termMonths: integer("term_months").array().$type<TermMonths>().notNull(),
    /** The first receipt and credit-note number of the year (screen 10's Receipts box, ADR-027): a new year starts at 1. */
    receiptStart: integer("receipt_start").notNull().default(1),
    creditNoteStart: integer("credit_note_start").notNull().default(1),
  },
  (t) => [
    check("academic_year_receipt_start_range", sql`${t.receiptStart} between 1 and 999999`),
    check("academic_year_credit_note_start_range", sql`${t.creditNoteStart} between 1 and 999999`),
    unique("academic_year_institution_label").on(t.institutionId, t.label),
    unique("academic_year_id_institution").on(t.id, t.institutionId), // lets a row name (year, institution) together
    check(
      "academic_year_rereg",
      sql`num_nonnulls(${t.reregOpens}, ${t.reregCloses}) in (0, 2) and ${t.reregOpens} <= ${t.reregCloses} and (${t.reregOpenedAt} is null or ${t.reregOpens} is not null)`,
    ),
    check("academic_year_dates", sql`${t.startDate} < ${t.endDate}`),
    check("academic_year_term_months", termMonthsInOrder(t.termMonths)),
    check(
      "academic_year_months_inside",
      sql`${t.termMonths}[3] < power(2, (extract(year from ${t.endDate}) - extract(year from ${t.startDate})) * 12 + extract(month from ${t.endDate}) - extract(month from ${t.startDate}) + 1)`,
    ),
  ],
);

/** Ties a row to its own institution's year: it can never point at the other's. */
export const ownYear = (table: string, t: { academicYearId: AnyPgColumn; institutionId: AnyPgColumn }) =>
  foreignKey({
    name: `${table}_year_fk`,
    columns: [t.academicYearId, t.institutionId],
    foreignColumns: [academicYear.id, academicYear.institutionId],
  });

export const institution = pgTable(
  "institution",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    shortCode: text("short_code").notNull().unique(),
    tradeLicenceNo: text("trade_licence_no"),
    address: text("address"),
    phone: text("phone"), // "+971…": the number parents call, printed wherever the address is
    logoPath: text("logo_path"),
    letterheadPath: text("letterhead_path"),
    // ADR-019: each institution's own admission-number format and starting number (screen 10)
    admissionNoFormat: text("admission_no_format").notNull(),
    admissionNoStart: integer("admission_no_start").notNull().default(1),
    /** The colour that stands for it, as its brochures and uniforms have it (ADR-044); a new one starts purple. */
    tone: text("tone", { enum: ["green", "purple"] })
      .notNull()
      .default("purple"),
    isMain: boolean("is_main").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    // M10, screen 10's Receipts box (F7, ADR-027): printed on every receipt; the formats feed the number counter
    trn: text("trn"),
    bankName: text("bank_name"),
    bankAccountName: text("bank_account_name"),
    bankAccountNo: text("bank_account_no"),
    iban: text("iban"),
    /** Where the school is, for the live map's mark (Q38): both or neither. */
    mapLat: doublePrecision("map_lat"),
    mapLng: doublePrecision("map_lng"),
    receiptNoFormat: text("receipt_no_format").notNull(),
    creditNoteFormat: text("credit_note_format").notNull(),
  },
  (t) => [
    uniqueIndex("institution_one_main")
      .on(t.isMain)
      .where(sql`${t.isMain}`),
    check("institution_tone", sql`${t.tone} in ('green', 'purple')`),
    check("institution_admission_no_start_positive", sql`${t.admissionNoStart} >= 1`),
    check(
      "institution_map_location",
      sql`(${t.mapLat} is null) = (${t.mapLng} is null) and ${t.mapLat} between -90 and 90 and ${t.mapLng} between -180 and 180`,
    ),
  ],
);

// ---- M2: programs, grades, fee structure, zones, divisions (docs/data-model.md §3) ----

const money = (name: string) => integer(name).notNull();
const nonNegative = (table: string, col: AnyPgColumn) => check(`${table}_${col.name}_non_negative`, sql`${col} >= 0`);

/** An institution's own program (ADR-048): the same name at both is two programs, and neither touches the other. */
export const program = pgTable(
  "program",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    name: text("name").notNull(),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [
    unique("program_institution_name").on(t.institutionId, t.name),
    unique("program_id_institution").on(t.id, t.institutionId),
  ],
);

export const grade = pgTable(
  "grade",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Its program's, so fees, divisions, plans and children can name (grade, institution) together. */
    institutionId: uuid("institution_id").notNull(),
    programId: uuid("program_id").notNull(),
    name: text("name").notNull(),
    sequence: integer("sequence").notNull(),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [
    foreignKey({
      name: "grade_program_fk",
      columns: [t.programId, t.institutionId],
      foreignColumns: [program.id, program.institutionId],
    }),
    unique("grade_program_name").on(t.programId, t.name),
    unique("grade_program_sequence").on(t.programId, t.sequence),
    unique("grade_id_institution").on(t.id, t.institutionId),
    unique("grade_id_program_institution").on(t.id, t.programId, t.institutionId),
  ],
);

/** Ties a row to a grade of its own institution, and to that grade's program. */
export const ownGrade = (
  table: string,
  t: { gradeId: AnyPgColumn; programId: AnyPgColumn; institutionId: AnyPgColumn },
) =>
  foreignKey({
    name: `${table}_grade_fk`,
    columns: [t.gradeId, t.programId, t.institutionId],
    foreignColumns: [grade.id, grade.programId, grade.institutionId],
  });

/**
 * Each grade's next grade (screen 10, A4), at any institution; empty is "Leaves (Alumni)", and no row is "Not set".
 * Re-registration and the year end read it.
 */
export const nextGrade = pgTable(
  "next_grade",
  {
    gradeId: uuid("grade_id").primaryKey(),
    institutionId: uuid("institution_id").notNull(),
    nextGradeId: uuid("next_grade_id").references(() => grade.id),
  },
  (t) => [
    foreignKey({
      name: "next_grade_grade_fk",
      columns: [t.gradeId, t.institutionId],
      foreignColumns: [grade.id, grade.institutionId],
    }),
    check("next_grade_not_itself", sql`${t.nextGradeId} <> ${t.gradeId}`),
  ],
);

/** An institution's own transport area (ADR-048); its price is a year's (`transport_rate`). */
export const area = pgTable(
  "area",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    name: text("name").notNull(),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [
    unique("area_institution_name").on(t.institutionId, t.name),
    unique("area_id_institution").on(t.id, t.institutionId),
  ],
);

/** Ties a row to an area of its own institution. */
export const ownArea = (table: string, t: { areaId: AnyPgColumn; institutionId: AnyPgColumn }) =>
  foreignKey({
    name: `${table}_area_fk`,
    columns: [t.areaId, t.institutionId],
    foreignColumns: [area.id, area.institutionId],
  });

export const transportRate = pgTable(
  "transport_rate",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    academicYearId: uuid("academic_year_id").notNull(),
    areaId: uuid("area_id").notNull(),
    monthlyFee: money("monthly_fee"),
  },
  (t) => [
    ownYear("transport_rate", t),
    ownArea("transport_rate", t),
    unique("transport_rate_inst_year_area").on(t.institutionId, t.academicYearId, t.areaId),
    nonNegative("transport_rate", t.monthlyFee),
  ],
);

export const tuitionRate = pgTable(
  "tuition_rate",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    programId: uuid("program_id").notNull(),
    gradeId: uuid("grade_id").notNull(),
    annualNew: money("annual_new"),
    annualRereg: money("annual_rereg"),
  },
  (t) => [
    ownYear("tuition_rate", t),
    unique("tuition_rate_inst_year_grade").on(t.institutionId, t.academicYearId, t.gradeId),
    ownGrade("tuition_rate", t),
    nonNegative("tuition_rate", t.annualNew),
    nonNegative("tuition_rate", t.annualRereg),
  ],
);

export const chargeBasis = pgEnum("charge_basis", ["one_time", "monthly"]);
export const feeAppliesTo = pgEnum("fee_applies_to", ["all_in_grade", "new_admissions", "selected"]);

export const feeType = pgTable(
  "fee_type",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    academicYearId: uuid("academic_year_id").notNull(),
    name: text("name").notNull(),
    chargeBasis: chargeBasis("charge_basis").notNull(),
    appliesTo: feeAppliesTo("applies_to").notNull(),
    sortOrder: integer("sort_order").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    /**
     * The months a monthly fee charges (owner, 7 Dec 2026, ADR-038), counted as the year's own are; EVERY_MONTH for
     * every month the year bills, and for a one-time fee.
     */
    monthMask: integer("month_mask").notNull().default(EVERY_MONTH),
    /** The term a one-time fee falls in; null for a monthly fee. */
    term: smallint("term"),
  },
  (t) => [
    ownYear("fee_type", t),
    unique("fee_type_inst_year_name").on(t.institutionId, t.academicYearId, t.name),
    check("fee_type_month_mask", sql`${t.monthMask} >= 0`),
    // EVERY_MONTH, written out: a constraint takes no parameters
    check("fee_type_months_monthly", sql`${t.chargeBasis} = 'monthly' or ${t.monthMask} = 2147483647`),
    check("fee_type_term", sql`${t.term} between 1 and 3`),
    check("fee_type_term_basis", sql`(${t.chargeBasis} = 'one_time') = (${t.term} is not null)`),
  ],
);

export const feeTypeAmount = pgTable(
  "fee_type_amount",
  {
    feeTypeId: uuid("fee_type_id")
      .notNull()
      .references(() => feeType.id),
    gradeId: uuid("grade_id")
      .notNull()
      .references(() => grade.id),
    amount: money("amount"),
  },
  (t) => [primaryKey({ columns: [t.feeTypeId, t.gradeId] }), nonNegative("fee_type_amount", t.amount)],
);

export const division = pgTable(
  "division",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    programId: uuid("program_id").notNull(),
    gradeId: uuid("grade_id").notNull(),
    name: text("name").notNull(),
    classTeacherId: uuid("class_teacher_id").references(() => staffMember.id),
    /** Since when the class has this teacher: the save's day, or the year's first day when later. Set with the teacher. */
    classTeacherSince: date("class_teacher_since"),
    capacity: integer("capacity").notNull(),
    /** A division is removed, never deleted (trigger); its name is free again and it is on no list. */
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedBy: uuid("removed_by"),
  },
  (t) => [
    ownYear("division", t),
    uniqueIndex("division_inst_year_grade_name")
      .on(t.institutionId, t.academicYearId, t.gradeId, t.name)
      .where(sql`${t.removedAt} is null`),
    // one class per teacher in a year at an institution (B9)
    uniqueIndex("division_teacher_year")
      .on(t.classTeacherId, t.institutionId, t.academicYearId)
      .where(sql`${t.classTeacherId} is not null and ${t.removedAt} is null`),
    check("division_teacher_since", sql`(${t.classTeacherId} is null) = (${t.classTeacherSince} is null)`),
    unique("division_id_institution").on(t.id, t.institutionId), // an acting place names (division, institution)
    unique("division_enrolment_key").on(t.id, t.institutionId, t.academicYearId, t.gradeId),
    ownGrade("division", t),
    check("division_capacity_positive", sql`${t.capacity} > 0`),
  ],
);
