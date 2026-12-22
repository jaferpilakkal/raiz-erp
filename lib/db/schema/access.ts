import { sql } from "drizzle-orm";
import { boolean, check, pgEnum, pgSchema, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { institution } from "./masters";

// the same list as ROLES in lib/authz (a unit test keeps them equal)
export const userRole = pgEnum("user_role", [
  "super_admin",
  "admission_officer",
  "academic_coordinator",
  "accountant",
  "institution_admin",
  "hr",
  "teacher",
  "transport_coordinator",
]);

const auth = pgSchema("auth");
const authUsers = auth.table("users", { id: uuid("id").primaryKey() });

export const userProfile = pgTable(
  "user_profile",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    role: userRole("role"), // says only "is Super Admin"; every other role is a staff_access row
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [check("user_profile_role", sql`${t.role} = 'super_admin'`)],
);

/**
 * How far somebody has read their bell; its items are worked out from the records (plan M18, decision 13). Not
 * audited: reading is not a change to a record.
 */
export const bellRead = pgTable("bell_read", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => userProfile.userId, { onDelete: "cascade" }),
  readTo: timestamp("read_to", { withTimezone: true }).notNull(),
});

export const staffAccess = pgTable(
  "staff_access",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => userProfile.userId, { onDelete: "cascade" }),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    role: userRole("role").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.institutionId, t.role] }),
    check("staff_access_role", sql`${t.role} <> 'super_admin'`),
  ],
);
