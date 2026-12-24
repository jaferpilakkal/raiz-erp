import { sql } from "drizzle-orm";
import {
  check,
  doublePrecision,
  foreignKey,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { userProfile } from "./access";
import { application, enrolment, student } from "./admission";
import { ownYear } from "./masters";

const at = (name: string) => timestamp(name, { withTimezone: true });

export const reRegistrationAnswer = pgEnum("re_registration_answer", ["re_register", "not_coming_back"]);

/**
 * What is known of a child's next school year before there is a place in it (stage 5, DR-49): the coordinator's mark,
 * the question and the parent's answer. One row for a child and the year re-registered for, which is the year of the
 * grade they go to: for KG 2 that is Raiz Learning Centre's, though Raiz Global asks. No row: moves up, not asked yet.
 */
export const reRegistration = pgTable(
  "re_registration",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => student.id),
    /** The year re-registered for, and whose it is. */
    academicYearId: uuid("academic_year_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    /** This year's place, whose institution asks. */
    enrolmentId: uuid("enrolment_id")
      .notNull()
      .references(() => enrolment.id),
    /** "Stays in the same grade" (Y2): who marked it and when; without it the child moves up. */
    staysBy: uuid("stays_by").references(() => userProfile.userId),
    staysAt: at("stays_at"),
    staysNote: text("stays_note"),
    /** When the question went out to this child's parents; null while only marked. */
    askedAt: at("asked_at"),
    answer: reRegistrationAnswer("answer"),
    /** Why the child does not come back. */
    reason: text("reason"),
    /** "Who said so, and how", when the office answered for the parent (Y5). */
    saidSo: text("said_so"),
    /** A family's sign-in or a member of staff, so no foreign key, as `email_send.sent_by`. */
    answeredBy: uuid("answered_by"),
    answeredAt: at("answered_at"),
    /** The form the answer made: an ordinary admission form for that year (Y0). */
    applicationId: uuid("application_id").unique("re_registration_application"),
    /** Where the sent form differs from the record ("Changed" on Submissions, Y6). */
    changed: text("changed").array(),
    /** The new home and its pin: they wait for the first day of the year re-registered for (Y4). */
    heldAddress: text("held_address"),
    heldPinLat: doublePrecision("held_pin_lat"),
    heldPinLng: doublePrecision("held_pin_lng"),
    /** The opening's mail: waits in the queue since, and went (or is being sent) at. Once the form is approved, the letter's. */
    mailQueuedAt: at("mail_queued_at"),
    mailedAt: at("mailed_at"),
    /** The office's reminder, the same way (Y5). */
    reminderQueuedAt: at("reminder_queued_at"),
    remindedAt: at("reminded_at"),
  },
  (t) => [
    ownYear("re_registration", t),
    unique("re_registration_student_year").on(t.studentId, t.academicYearId),
    // the form is for the same institution and year
    foreignKey({
      name: "re_registration_application_fk",
      columns: [t.applicationId, t.institutionId, t.academicYearId],
      foreignColumns: [application.id, application.institutionId, application.academicYearId],
    }),
    index("re_registration_enrolment").on(t.enrolmentId),
    index("re_registration_mail_queue")
      .on(t.mailQueuedAt)
      .where(sql`${t.mailQueuedAt} is not null`),
    check("re_registration_stays", sql`num_nonnulls(${t.staysBy}, ${t.staysAt}) in (0, 2)`),
    check("re_registration_stays_note", sql`${t.staysNote} is null or ${t.staysAt} is not null`),
    check("re_registration_answered", sql`num_nonnulls(${t.answer}, ${t.answeredBy}, ${t.answeredAt}) in (0, 3)`),
    check(
      "re_registration_reason",
      sql`(${t.answer} is not distinct from 'not_coming_back') = (coalesce(trim(${t.reason}), '') <> '')`,
    ),
    check("re_registration_said_so", sql`${t.saidSo} is null or ${t.answer} is not null`),
    // "Re-register" is always a form; one taken back later ("Not coming back") keeps the form it had
    check("re_registration_form", sql`${t.answer} is distinct from 're_register' or ${t.applicationId} is not null`),
    check("re_registration_pin", sql`num_nonnulls(${t.heldPinLat}, ${t.heldPinLng}) in (0, 2)`),
    check(
      "re_registration_pin_range",
      sql`${t.heldPinLat} between -90 and 90 and ${t.heldPinLng} between -180 and 180`,
    ),
  ],
);
