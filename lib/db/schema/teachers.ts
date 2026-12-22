// The Teachers portal's own tables (stage 2, decision 1): written only by lib/workflows/teachers/.
import { sql } from "drizzle-orm";
import { foreignKey, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { staffLeave, staffMember } from "./hr";
import { division } from "./masters";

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
