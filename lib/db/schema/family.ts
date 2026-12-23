import { sql } from "drizzle-orm";
import { check, integer, pgEnum, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";

export const guardianRelation = pgEnum("guardian_relation", ["father", "mother"]);

/** One record above the children of a family, at both institutions (ADR-048's one shared record of stage 4). */
export const family = pgTable(
  "family",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Small and trimmed, as the parent's login compares it; null for a family with no login yet. */
    loginEmail: text("login_email"),
    villaDetails: text("villa_details"),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    unique("family_login_email").on(t.loginEmail),
    check(
      "family_login_email_normalised",
      sql`${t.loginEmail} = lower(btrim(${t.loginEmail})) and ${t.loginEmail} <> ''`,
    ),
  ],
);

/** Father and mother of the family's children. A table, not columns: the parent portal later signs guardians in. */
export const guardian = pgTable(
  "guardian",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => family.id),
    relation: guardianRelation("relation").notNull(),
    fullName: text("full_name").notNull(),
    profession: text("profession"),
    mobile: text("mobile"),
    whatsapp: text("whatsapp"),
    email: text("email"),
  },
  (t) => [unique("guardian_family_relation").on(t.familyId, t.relation)],
);
