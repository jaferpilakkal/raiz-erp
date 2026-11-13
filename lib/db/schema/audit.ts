import { bigserial, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { userProfile } from "./access";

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
  actorUserId: uuid("actor_user_id")
    .notNull()
    .references(() => userProfile.userId),
  what: text("what").notNull(),
  filters: jsonb("filters").notNull(),
  rowCount: integer("row_count").notNull(),
});
