import { sql } from "drizzle-orm";
import { check, index, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { application, enrolment } from "./admission";
import { document } from "./documents";

/** What a mail is about (the owner, 8 Dec 2026; ADR-041): every step that writes to the parents, and one to staff. */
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
]);
export const emailStatus = pgEnum("email_status", ["sent", "failed"]);

/**
 * One row per address and attempt (ADR-029): what was sent, about which document, form or student, to whom, and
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
    toAddress: text("to_address").notNull(),
    status: emailStatus("status").notNull(),
    error: text("error"),
    /** No foreign key, as the audit log's actor: removing a staff account is never held back by the mail log. */
    sentBy: uuid("sent_by"),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "email_send_subject",
      sql`${t.documentId} is not null or ${t.applicationId} is not null or ${t.enrolmentId} is not null`,
    ),
    check("email_send_error", sql`(${t.status} = 'failed') = (${t.error} is not null)`),
    index("email_send_document_sent").on(t.documentId, t.sentAt),
    index("email_send_enrolment_sent").on(t.enrolmentId, t.sentAt),
    index("email_send_application_sent").on(t.applicationId, t.sentAt),
  ],
);
