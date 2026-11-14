import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { userProfile } from "./access";
import { academicYear, area, grade, institution, institutionProgram } from "./masters";

export const admissionType = pgEnum("admission_type", ["new", "re_registration"]);
export const applicationStatus = pgEnum("application_status", ["submitted", "needs_info", "approved", "rejected"]);
export const applicationSource = pgEnum("application_source", ["public_form", "manual"]);
export const siblingVerdict = pgEnum("sibling_verdict", ["verified", "not_eligible"]);
export const gender = pgEnum("gender", ["girl", "boy"]);
export const studentStatus = pgEnum("student_status", ["active", "withdrawn", "alumni"]);
export const enrolmentStatus = pgEnum("enrolment_status", ["approved", "enrolled", "completed", "withdrawn"]);

/** Upper-cased and trimmed, so case or spaces cannot slip a second copy of a number past a unique index (ADR-015). */
const normalised = (c: AnyPgColumn) => sql`${c} = upper(btrim(${c}))`;

/**
 * A person, with one admission number for life (data-model §3). M4 has the columns the sibling search and the number
 * rule read; approval (M5) adds the rest. No M4 workflow creates a student (ADR-007, ADR-015).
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
    version: integer("version").notNull().default(1),
  },
  (t) => [check("student_admission_no_normalised", normalised(t.admissionNo))],
);

/** One academic year of a student: grade, institution, status. M5 adds the approval and fee plan columns, M7 the division. */
export const enrolment = pgTable(
  "enrolment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => student.id),
    academicYearId: uuid("academic_year_id")
      .notNull()
      .references(() => academicYear.id),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    programId: uuid("program_id").notNull(),
    gradeId: uuid("grade_id").notNull(),
    status: enrolmentStatus("status").notNull().default("approved"),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    unique("enrolment_student_year").on(t.studentId, t.academicYearId),
    foreignKey({
      name: "enrolment_institution_program_fk",
      columns: [t.institutionId, t.programId],
      foreignColumns: [institutionProgram.institutionId, institutionProgram.programId],
    }),
    foreignKey({
      name: "enrolment_grade_program_fk",
      columns: [t.gradeId, t.programId],
      foreignColumns: [grade.id, grade.programId],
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
    academicYearId: uuid("academic_year_id")
      .notNull()
      .references(() => academicYear.id),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    programId: uuid("program_id").notNull(),
    gradeId: uuid("grade_id").notNull(),
    admissionType: admissionType("admission_type").notNull(),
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

    previousSchool: text("previous_school").notNull(),
    completedClass: text("completed_class").notNull(),
    schoolCountry: text("school_country"),
    curriculum: text("curriculum"),
    medicalInfo: text("medical_info").notNull(),

    areaId: uuid("area_id")
      .notNull()
      .references(() => area.id),
    villaDetails: text("villa_details").notNull(),
    transportOptIn: boolean("transport_opt_in").notNull(),
    pickupPoint: text("pickup_point"),

    claimedAdmissionNo: text("claimed_admission_no"),
    siblingClaimed: boolean("sibling_claimed").notNull(),
    siblingClaimText: text("sibling_claim_text"),

    // officer columns (M4); fee_plan_id comes with the fee_plan table (M5)
    admissionNo: text("admission_no"),
    admissionDate: date("admission_date"),
    siblingVerdict: siblingVerdict("sibling_verdict"),
    siblingStudentId: uuid("sibling_student_id").references(() => student.id),
    siblingVerifiedBy: uuid("sibling_verified_by").references(() => userProfile.userId),
    siblingVerifiedAt: timestamp("sibling_verified_at", { withTimezone: true }),
    needsInfoNote: text("needs_info_note"),
    rejectionReason: text("rejection_reason"),
    reviewedBy: uuid("reviewed_by").references(() => userProfile.userId),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    foreignKey({
      name: "application_institution_program_fk",
      columns: [t.institutionId, t.programId],
      foreignColumns: [institutionProgram.institutionId, institutionProgram.programId],
    }),
    foreignKey({
      name: "application_grade_program_fk",
      columns: [t.gradeId, t.programId],
      foreignColumns: [grade.id, grade.programId],
    }),
    uniqueIndex("application_open_admission_no")
      .on(t.admissionNo)
      .where(sql`${t.status} in ('submitted', 'needs_info')`),
    index("application_inst_status_submitted").on(t.institutionId, t.status, t.submittedAt),
    index("application_name_dob").on(sql`lower(trim(${t.studentName}))`, t.dob),
    check("application_admission_no_normalised", normalised(t.admissionNo)),
    // the form asks for one parent's name; a lock-switch save must not clear both (M4)
    check("application_parent_named", sql`${t.fatherName} is not null or ${t.motherName} is not null`),
  ],
);

/** Fixed-window counters for the public form (ADR-011). Not audited: it is operational noise, not business data. */
export const rateLimit = pgTable("rate_limit", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
  hits: integer("hits").notNull(),
});
