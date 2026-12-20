import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { enrolment } from "./admission";
import { payment, refund } from "./collection";

export const documentKind = pgEnum("document_kind", [
  "admission_letter",
  "id_card",
  "ot_card",
  "receipt",
  "credit_note",
  "refund_letter",
]);
export const documentReason = pgEnum("document_reason", [
  "approval",
  "allocation",
  "change",
  "photo",
  "payment",
  "refund",
  "cancellation",
  "return",
]);

/**
 * One printed version of a student's document (ADR-008, data-model §3). The snapshot is everything the template prints,
 * already formatted; a new version is written only when its hash moves. Rows are never changed or deleted (trigger).
 */
export const document = pgTable(
  "document",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enrolmentId: uuid("enrolment_id")
      .notNull()
      .references(() => enrolment.id),
    kind: documentKind("kind").notNull(),
    version: integer("version").notNull(),
    snapshot: jsonb("snapshot").notNull(),
    contentHash: text("content_hash").notNull(),
    templateVersion: text("template_version").notNull(),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
    reason: documentReason("reason").notNull(),
    /** Set for money documents (receipt); null for letters and cards. */
    paymentId: uuid("payment_id"),
    /** Set for a refund letter and a refund's credit note (M14). */
    refundId: uuid("refund_id"),
  },
  (t) => [
    // a document names its own student's payment (a null payment_id is not checked)
    foreignKey({
      name: "document_payment_fk",
      columns: [t.paymentId, t.enrolmentId],
      foreignColumns: [payment.id, payment.enrolmentId],
    }),
    // versions exist only for the letter and the cards; a money document is version 1 and never superseded (ADR-026)
    uniqueIndex("document_enrolment_kind_version")
      .on(t.enrolmentId, t.kind, t.version)
      .where(sql`${t.kind} in ('admission_letter', 'id_card', 'ot_card')`),
    foreignKey({
      name: "document_refund_fk",
      columns: [t.refundId, t.enrolmentId],
      foreignColumns: [refund.id, refund.enrolmentId],
    }),
    uniqueIndex("document_refund_kind")
      .on(t.refundId, t.kind)
      .where(sql`${t.refundId} is not null`),
    uniqueIndex("document_payment_kind")
      .on(t.paymentId, t.kind)
      .where(sql`${t.paymentId} is not null`),
    // each kind names what it is about and nothing else (DR-72)
    check(
      "document_receipt_payment",
      sql`${t.kind} <> 'receipt' or (${t.paymentId} is not null and ${t.refundId} is null)`,
    ),
    check(
      "document_refund_letter",
      sql`${t.kind} <> 'refund_letter' or (${t.refundId} is not null and ${t.paymentId} is null)`,
    ),
    check(
      "document_no_money",
      sql`${t.kind} in ('receipt', 'credit_note', 'refund_letter') or (${t.paymentId} is null and ${t.refundId} is null)`,
    ),
    // a credit note is for a cancelled receipt (payment_id) or for a refund (refund_id), never both
    check(
      "document_credit_note_key",
      sql`${t.kind} <> 'credit_note' or (${t.paymentId} is not null) <> (${t.refundId} is not null)`,
    ),
    check("document_version_positive", sql`${t.version} >= 1`),
  ],
);
