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
import { payment } from "./collection";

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
    uniqueIndex("document_payment_kind")
      .on(t.paymentId, t.kind)
      .where(sql`${t.paymentId} is not null`),
    check("document_receipt_payment", sql`${t.kind} <> 'receipt' or ${t.paymentId} is not null`),
    check("document_version_positive", sql`${t.version} >= 1`),
  ],
);
