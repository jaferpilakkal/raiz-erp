import { sql } from "drizzle-orm";
import { bigserial, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { academicYear } from "./masters";

export const auditAction = pgEnum("audit_action", ["insert", "update", "delete"]);

/** Written only by the audit trigger (see the custom migration). Append-only. */
export const changeLog = pgTable(
  "change_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    actorUserId: uuid("actor_user_id"),
    tableName: text("table_name").notNull(),
    rowId: uuid("row_id"),
    action: auditAction("action").notNull(),
    old: jsonb("old"),
    new: jsonb("new"),
    changedColumns: text("changed_columns").array(),
    reason: text("reason"),
  },
  (t) => [index("change_log_table_row_at").on(t.tableName, t.rowId, t.at)],
);

/** One row per staff data export (standards §1.6: exports are audited). Written through withActor, so it is audited too. */
export const exportLog = pgTable("export_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  // no FK, as change_log: an audit row must not stop a staff account being deleted (ADR-021)
  actorUserId: uuid("actor_user_id").notNull(),
  what: text("what").notNull(),
  filters: jsonb("filters").notNull(),
  rowCount: integer("row_count").notNull(),
});

export const unlockRecord = pgEnum("unlock_record", [
  "application",
  "enrolment",
  "division",
  "masters",
  "books",
  "staff",
  "hr",
  "circular",
  "bus",
  "bus_route",
  "family",
]);

/**
 * One row per lock switch turned on, written before the section opens (screen 13: "records who unlocked"), so an
 * unlock that ends in Cancel is on record too. Append-only (custom migration); written through withActor.
 */
export const unlockEvent = pgTable(
  "unlock_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    // no FK, as change_log: an audit row must not stop a staff account being deleted (ADR-021)
    actorUserId: uuid("actor_user_id").notNull(),
    record: unlockRecord("record").notNull(),
    /** The application, enrolment, division, staff member, circular or family; for books and hr the institution; for masters the institution, program or staff member, if any. */
    recordId: uuid("record_id"),
    /** Masters only: the year of a fee table, fee type or transport section. */
    academicYearId: uuid("academic_year_id").references(() => academicYear.id),
    section: text("section").notNull(),
  },
  (t) => [
    index("unlock_event_record_at").on(t.record, t.recordId, t.at),
    check("unlock_event_record_id", sql`${t.record} = 'masters' or ${t.recordId} is not null`),
  ],
);
