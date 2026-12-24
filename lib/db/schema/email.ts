import { sql } from "drizzle-orm";
import { check, date, index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { application, enrolment } from "./admission";
import { document } from "./documents";
import { family } from "./family";
import { salaryLine } from "./hr";
import { institution } from "./masters";

/**
 * What a mail is about (the owner, 8 Dec 2026; ADR-041): every step that writes to the parents, one to staff, HR's two
 * (M18), a child's absence and answered leave request (stage 2), an answered transport request (stage 3), a family's
 * login and the reminder of the 28th (stage 4), the question of re-registration with its reminder, and the leaving
 * certificate (stage 5).
 */
export const emailKind = pgEnum("email_kind", [
  "form_received",
  "needs_info",
  "rejected",
  "approved",
  "allocated",
  "receipt",
  "refund",
  "cancelled",
  "fee_reminder",
  "refund_requested",
  "salary_slip",
  "staff_expiry",
  "absence",
  "leave_answered",
  "transport_answered",
  "family_invite",
  "family_password",
  "family_answered",
  "month_reminder",
  "rereg_open",
  "rereg_reminder",
  "leaving_certificate",
]);
export const emailStatus = pgEnum("email_status", ["sent", "failed"]);

/**
 * One row per address and attempt (ADR-029): what was sent, about which document, form, student, slip or school, to whom, and
 * whether the mail server took it. "Send again" adds rows; none is ever changed or deleted (trigger). `sent_by` is
 * null for the mail a parent's own form sets off.
 */
export const emailSend = pgTable(
  "email_send",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: emailKind("kind").notNull(),
    documentId: uuid("document_id").references(() => document.id),
    applicationId: uuid("application_id").references(() => application.id),
    enrolmentId: uuid("enrolment_id").references(() => enrolment.id),
    salaryLineId: uuid("salary_line_id").references(() => salaryLine.id),
    /** Whose HR the daily mail about staff documents went to. */
    institutionId: uuid("institution_id").references(() => institution.id),
    /** The family a mail went to: every mail to a family names it (DR-71). */
    familyId: uuid("family_id").references(() => family.id),
    /** The month a reminder of the 28th is about, as its first day. */
    month: date("month"),
    toAddress: text("to_address").notNull(),
    status: emailStatus("status").notNull(),
    error: text("error"),
    /** No foreign key, as the audit log's actor: removing a staff account is never held back by the mail log. */
    sentBy: uuid("sent_by"),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // each kind names what it is about and nothing else (DR-72); as text where a kind was added, since Postgres refuses
    // a new enum value in the transaction that adds it
    check(
      "email_send_subject",
      sql`(${t.documentId} is not null) = (${t.kind}::text in ('approved', 'receipt', 'refund', 'cancelled', 'leaving_certificate'))
        and (${t.applicationId} is not null) = (${t.kind} in ('form_received', 'needs_info', 'rejected', 'approved'))
        and (${t.enrolmentId} is not null) = (${t.kind}::text in ('approved', 'allocated', 'receipt', 'refund', 'cancelled', 'fee_reminder', 'refund_requested', 'absence', 'leave_answered', 'transport_answered', 'leaving_certificate'))
        and (${t.salaryLineId} is not null) = (${t.kind} = 'salary_slip')
        and (${t.institutionId} is not null) = (${t.kind} = 'staff_expiry')`,
    ),
    // NOT VALID in the migration (drizzle cannot say it): mails from before stage 4 name no family and stay as they are
    check(
      "email_send_family",
      sql`${t.familyId} is not null or ${t.kind}::text not in ('approved', 'allocated', 'receipt', 'refund', 'cancelled', 'fee_reminder', 'absence', 'leave_answered', 'transport_answered', 'family_invite', 'family_password', 'family_answered', 'month_reminder', 'rereg_open', 'rereg_reminder', 'leaving_certificate')`,
    ),
    check("email_send_month", sql`(${t.month} is not null) = (${t.kind}::text = 'month_reminder')`),
    // one reminder a month to each address of a family; `month` is filled for that kind alone, and an index cannot
    // compare a value its own migration adds
    uniqueIndex("email_send_month_once")
      .on(t.familyId, t.month, t.toAddress)
      .where(sql`${t.month} is not null and ${t.status} = 'sent'`),
    check("email_send_error", sql`(${t.status} = 'failed') = (${t.error} is not null)`),
    index("email_send_document_sent").on(t.documentId, t.sentAt),
    index("email_send_enrolment_sent").on(t.enrolmentId, t.sentAt),
    index("email_send_application_sent").on(t.applicationId, t.sentAt),
    index("email_send_family_sent").on(t.familyId, t.sentAt),
  ],
);
