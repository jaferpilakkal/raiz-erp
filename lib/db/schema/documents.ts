import { sql } from "drizzle-orm";
import { check, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { enrolment } from "./admission";

export const documentKind = pgEnum("document_kind", ["admission_letter", "id_card", "ot_card"]);
export const documentReason = pgEnum("document_reason", ["approval", "allocation", "change", "photo"]);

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
  },
  (t) => [
    unique("document_enrolment_kind_version").on(t.enrolmentId, t.kind, t.version),
    check("document_version_positive", sql`${t.version} >= 1`),
  ],
);
