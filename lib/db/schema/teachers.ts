// The Teachers portal's own tables (stage 2, decision 1): written only by lib/workflows/teachers/.
import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { enrolment } from "./admission";
import { staffLeave, staffMember } from "./hr";
import { division, institution } from "./masters";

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
