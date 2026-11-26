import { boolean, pgEnum, pgSchema, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";
import { institution } from "./masters";

// the same list as ROLES in lib/authz (a unit test keeps them equal)
export const userRole = pgEnum("user_role", ["super_admin", "admission_officer", "academic_coordinator", "accountant"]);

const auth = pgSchema("auth");
const authUsers = auth.table("users", { id: uuid("id").primaryKey() });

export const userProfile = pgTable("user_profile", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  fullName: text("full_name").notNull(),
  role: userRole("role").notNull(),
  isActive: boolean("is_active").notNull().default(true),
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
  },
  (t) => [primaryKey({ columns: [t.userId, t.institutionId] })],
);
