// The Teachers portal's own tables (stage 2, decision 1): written only by lib/workflows/teachers/.
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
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
import { enrolment } from "./admission";
import { family } from "./family";
import { staffLeave, staffMember } from "./hr";
import { division, grade, institution, ownYear } from "./masters";

/**
 * Who acts as class teacher while the class teacher is on a long leave (decision 3, B9). It has no dates of its own:
 * they are the leave's. It does not count against one class per teacher. A place is ended, never deleted (trigger).
 */
export const actingClassTeacher = pgTable(
  "acting_class_teacher",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    divisionId: uuid("division_id").notNull(),
    /** The person, not an employment: a teacher may be employed by the other institution. */
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staffMember.id),
    leaveId: uuid("leave_id")
      .notNull()
      .references(() => staffLeave.id),
    namedBy: uuid("named_by").notNull(),
    namedAt: timestamp("named_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** Null on a live place, and on one the daily run ended. */
    endedBy: uuid("ended_by"),
  },
  (t) => [
    foreignKey({
      columns: [t.divisionId, t.institutionId],
      foreignColumns: [division.id, division.institutionId],
      name: "acting_class_teacher_division_fk",
    }),
    uniqueIndex("acting_class_teacher_live")
      .on(t.divisionId, t.leaveId)
      .where(sql`${t.endedAt} is null`),
  ],
);

export const teacherRemarkKind = pgEnum("teacher_remark_kind", ["appreciation", "remark"]);

/**
 * An appreciation or a remark about a teacher, at one institution (T3). Corrected or removed behind the switch (gap 10),
 * never deleted (trigger); a corrected file's old object stays in the bucket `teachers`.
 */
export const teacherRemark = pgTable(
  "teacher_remark",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    /** The person, not an employment: a teacher may be employed by the other institution. */
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staffMember.id),
    kind: teacherRemarkKind("kind").notNull(),
    text: text("text").notNull(),
    path: text("path"),
    /** The file as it was called when chosen: what the screens show. */
    fileName: text("file_name"),
    addedBy: uuid("added_by").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedBy: uuid("removed_by"),
  },
  (t) => [
    index("teacher_remark_staff").on(t.staffId, t.addedAt),
    check("teacher_remark_text", sql`trim(${t.text}) <> ''`),
    check(
      "teacher_remark_path",
      sql`${t.path} like ${t.institutionId}::text || '/%' and ${t.path} ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\\.(pdf|jpg)$'`,
    ),
    check("teacher_remark_file", sql`(${t.path} is null) = (${t.fileName} is null)`),
    check("teacher_remark_removed", sql`(${t.removedAt} is null) = (${t.removedBy} is null)`),
  ],
);

/**
 * An appreciation or a remark about a student, on the year's enrolment (T7). Only the class teacher of the day writes,
 * corrects or removes one (gap 10); never deleted (trigger), and a corrected file's old object stays in the bucket.
 */
export const studentRemark = pgTable(
  "student_remark",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enrolmentId: uuid("enrolment_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    kind: teacherRemarkKind("kind").notNull(),
    text: text("text").notNull(),
    path: text("path"),
    /** The file as it was called when chosen: what the screens show. */
    fileName: text("file_name"),
    addedBy: uuid("added_by").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedBy: uuid("removed_by"),
  },
  (t) => [
    foreignKey({
      columns: [t.enrolmentId, t.institutionId, t.academicYearId],
      foreignColumns: [enrolment.id, enrolment.institutionId, enrolment.academicYearId],
      name: "student_remark_enrolment_fk",
    }),
    index("student_remark_enrolment").on(t.enrolmentId, t.addedAt),
    check("student_remark_text", sql`trim(${t.text}) <> ''`),
    check(
      "student_remark_path",
      sql`${t.path} like ${t.institutionId}::text || '/%' and ${t.path} ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\\.(pdf|jpg)$'`,
    ),
    check("student_remark_file", sql`(${t.path} is null) = (${t.fileName} is null)`),
    check("student_remark_removed", sql`(${t.removedAt} is null) = (${t.removedBy} is null)`),
  ],
);

/** How a leave request ended; null while it waits. Closed: the child left (gap 17). */
export const leaveRequestOutcome = pgEnum("leave_request_outcome", ["approved", "rejected", "closed", "taken_back"]);

/**
 * A parent's request for leave (decision 7, T8). It ends once (trigger) and is never deleted (trigger). Who may answer
 * it is worked out from the child's class today, so a new class teacher gets the waiting ones with no row moved.
 */
export const leaveRequest = pgTable(
  "leave_request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enrolmentId: uuid("enrolment_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    fromDate: date("from_date").notNull(),
    toDate: date("to_date").notNull(),
    halfDay: boolean("half_day").notNull().default(false),
    reason: text("reason").notNull(),
    path: text("path"),
    /** The file as it was called when chosen: what the screens show. */
    fileName: text("file_name"),
    askedBy: uuid("asked_by").notNull(),
    askedAt: timestamp("asked_at", { withTimezone: true }).notNull().defaultNow(),
    outcome: leaveRequestOutcome("outcome"),
    /** The reason the parent is given; only a rejected request has one. */
    answerReason: text("answer_reason"),
    answeredBy: uuid("answered_by"),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      columns: [t.enrolmentId, t.institutionId, t.academicYearId],
      foreignColumns: [enrolment.id, enrolment.institutionId, enrolment.academicYearId],
      name: "leave_request_enrolment_fk",
    }),
    unique("leave_request_id_enrolment").on(t.id, t.enrolmentId),
    index("leave_request_enrolment").on(t.enrolmentId, t.fromDate),
    index("leave_request_waiting")
      .on(t.institutionId)
      .where(sql`${t.outcome} is null`),
    check("leave_request_dates", sql`${t.fromDate} <= ${t.toDate}`),
    check("leave_request_half", sql`not ${t.halfDay} or ${t.fromDate} = ${t.toDate}`),
    check("leave_request_reason", sql`trim(${t.reason}) <> ''`),
    check(
      "leave_request_path",
      sql`${t.path} like ${t.institutionId}::text || '/%' and ${t.path} ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\\.(pdf|jpg)$'`,
    ),
    check("leave_request_file", sql`(${t.path} is null) = (${t.fileName} is null)`),
    // the night a school year ends closes what still waits, and nobody did it
    check(
      "leave_request_answered",
      sql`num_nonnulls(${t.outcome}, ${t.answeredBy}, ${t.answeredAt}) = any (case when ${t.outcome} = 'closed' then array[2, 3] else array[0, 3] end) and (${t.outcome} is null) = (${t.answeredAt} is null)`,
    ),
    check(
      "leave_request_answer_reason",
      sql`(${t.outcome} is not distinct from 'rejected') = (coalesce(trim(${t.answerReason}), '') <> '')`,
    ),
  ],
);

/**
 * One child away on one day (decision 6, T9); one live row for each child and day. Whether the day counts is decided
 * when it is read, against the institution's holidays as they stand then (ADR-055). Removed, never deleted (trigger).
 */
export const studentAbsence = pgTable(
  "student_absence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enrolmentId: uuid("enrolment_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    day: date("day").notNull(),
    halfDay: boolean("half_day").notNull().default(false),
    /** Null: "Not told". */
    reason: text("reason"),
    /** The approved request the day belongs to; null for an absence without leave. */
    requestId: uuid("request_id"),
    recordedBy: uuid("recorded_by").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedBy: uuid("removed_by"),
  },
  (t) => [
    foreignKey({
      columns: [t.enrolmentId, t.institutionId, t.academicYearId],
      foreignColumns: [enrolment.id, enrolment.institutionId, enrolment.academicYearId],
      name: "student_absence_enrolment_fk",
    }),
    foreignKey({
      columns: [t.requestId, t.enrolmentId],
      foreignColumns: [leaveRequest.id, leaveRequest.enrolmentId],
      name: "student_absence_request_fk",
    }),
    uniqueIndex("student_absence_live")
      .on(t.enrolmentId, t.day)
      .where(sql`${t.removedAt} is null`),
    check("student_absence_weekday", sql`extract(isodow from ${t.day}) < 6`),
    check("student_absence_reason", sql`trim(${t.reason}) <> ''`),
    check("student_absence_removed", sql`(${t.removedAt} is null) = (${t.removedBy} is null)`),
  ],
);

/**
 * A child's report card for one term of the year (T10): a PDF made outside Raiz. Never written over: Replace adds a row
 * and marks the old one, whose file stays in the bucket `teachers`. Never deleted (trigger).
 */
export const reportCard = pgTable(
  "report_card",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enrolmentId: uuid("enrolment_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    term: smallint("term").notNull(),
    path: text("path").notNull(),
    /** The file as it was called when chosen: what the screens show. */
    fileName: text("file_name").notNull(),
    uploadedBy: uuid("uploaded_by").notNull(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
    replacedAt: timestamp("replaced_at", { withTimezone: true }),
    replacedBy: uuid("replaced_by"),
  },
  (t) => [
    foreignKey({
      columns: [t.enrolmentId, t.institutionId, t.academicYearId],
      foreignColumns: [enrolment.id, enrolment.institutionId, enrolment.academicYearId],
      name: "report_card_enrolment_fk",
    }),
    uniqueIndex("report_card_newest")
      .on(t.enrolmentId, t.term)
      .where(sql`${t.replacedAt} is null`),
    check("report_card_term", sql`${t.term} between 1 and 3`),
    check(
      "report_card_path",
      sql`${t.path} like ${t.institutionId}::text || '/%' and ${t.path} ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\\.pdf$'`,
    ),
    check("report_card_replaced", sql`(${t.replacedAt} is null) = (${t.replacedBy} is null)`),
  ],
);

/** A class's timetable for its year, one file (T10); replaced and kept as a report card is. */
export const divisionTimetable = pgTable(
  "division_timetable",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    divisionId: uuid("division_id").notNull(),
    path: text("path").notNull(),
    fileName: text("file_name").notNull(),
    uploadedBy: uuid("uploaded_by").notNull(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
    replacedAt: timestamp("replaced_at", { withTimezone: true }),
    replacedBy: uuid("replaced_by"),
  },
  (t) => [
    foreignKey({
      columns: [t.divisionId, t.institutionId],
      foreignColumns: [division.id, division.institutionId],
      name: "division_timetable_division_fk",
    }),
    uniqueIndex("division_timetable_newest")
      .on(t.divisionId)
      .where(sql`${t.replacedAt} is null`),
    check(
      "division_timetable_path",
      sql`${t.path} like ${t.institutionId}::text || '/%' and ${t.path} ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\\.(pdf|jpg)$'`,
    ),
    check("division_timetable_replaced", sql`(${t.replacedAt} is null) = (${t.replacedBy} is null)`),
  ],
);

export const circularReaders = pgEnum("circular_readers", ["parents", "teachers"]);
/** Who a circular is from: the coordinator's is Academic, an admin's Management (gap 9). */
export const circularSender = pgEnum("circular_sender", ["academic", "management"]);

/**
 * A notice for parents or teachers (T5, decision 9), of one institution and one of its years: the year of the day it is
 * posted (DR-17). A teachers' circular is for every teacher there. Withdrawn, never deleted (trigger).
 */
export const circular = pgTable(
  "circular",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    academicYearId: uuid("academic_year_id").notNull(),
    readers: circularReaders("readers").notNull(),
    sender: circularSender("sender").notNull(),
    title: text("title").notNull(),
    text: text("text").notNull(),
    path: text("path"),
    /** The file as it was called when chosen: what the screens show. */
    fileName: text("file_name"),
    link: text("link"),
    postedBy: uuid("posted_by").notNull(),
    postedAt: timestamp("posted_at", { withTimezone: true }).notNull().defaultNow(),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    withdrawnBy: uuid("withdrawn_by"),
  },
  (t) => [
    ownYear("circular", t),
    unique("circular_audience_key").on(t.id, t.institutionId, t.academicYearId, t.readers),
    index("circular_institution").on(t.institutionId, t.readers, t.postedAt),
    check("circular_title", sql`trim(${t.title}) <> ''`),
    check("circular_text", sql`trim(${t.text}) <> ''`),
    check(
      "circular_path",
      sql`${t.path} like ${t.institutionId}::text || '/%' and ${t.path} ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\\.(pdf|jpg)$'`,
    ),
    check("circular_file", sql`(${t.path} is null) = (${t.fileName} is null)`),
    check("circular_link", sql`${t.link} ~ '^https?://'`),
    check("circular_file_or_link", sql`${t.path} is null or ${t.link} is null`),
    check("circular_withdrawn", sql`(${t.withdrawnAt} is null) = (${t.withdrawnBy} is null)`),
  ],
);

/**
 * Whom a parents' circular is for: a grade, or one class of it. No row: the whole institution. The keys keep each to the
 * circular's own institution and year, and off a teachers' circular.
 */
export const circularAudience = pgTable(
  "circular_audience",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    circularId: uuid("circular_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    readers: circularReaders("readers").notNull().default("parents"),
    gradeId: uuid("grade_id").notNull(),
    /** Null: every class of the grade. */
    divisionId: uuid("division_id"),
  },
  (t) => [
    foreignKey({
      columns: [t.circularId, t.institutionId, t.academicYearId, t.readers],
      foreignColumns: [circular.id, circular.institutionId, circular.academicYearId, circular.readers],
      name: "circular_audience_circular_fk",
    }),
    foreignKey({
      columns: [t.gradeId, t.institutionId],
      foreignColumns: [grade.id, grade.institutionId],
      name: "circular_audience_grade_fk",
    }),
    foreignKey({
      columns: [t.divisionId, t.institutionId, t.academicYearId, t.gradeId],
      foreignColumns: [division.id, division.institutionId, division.academicYearId, division.gradeId],
      name: "circular_audience_division_fk",
    }),
    unique("circular_audience_once").on(t.circularId, t.gradeId, t.divisionId).nullsNotDistinct(),
    check("circular_audience_parents", sql`${t.readers} = 'parents'`),
  ],
);

/** Who has opened which circular: what "New" is worked out from (T11). Not audited, as `bell_read`: a page read is no record. */
export const circularRead = pgTable(
  "circular_read",
  {
    circularId: uuid("circular_id")
      .notNull()
      .references(() => circular.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => userProfile.userId, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.circularId, t.userId] })],
);

/** The same for a family (stage 4): "New until opened" on the parent's pages. Not audited either. */
export const familyCircularRead = pgTable(
  "family_circular_read",
  {
    circularId: uuid("circular_id")
      .notNull()
      .references(() => circular.id),
    familyId: uuid("family_id")
      .notNull()
      .references(() => family.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.circularId, t.familyId] })],
);
