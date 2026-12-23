import { sql } from "drizzle-orm";
import { check, index, integer, pgEnum, pgSchema, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

const authUsers = pgSchema("auth").table("users", { id: uuid("id").primaryKey() });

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

const at = (name: string) => timestamp(name, { withTimezone: true });

/** A family's login (ADR-059): its Supabase sign-in, under an address of ours, and what became of it. */
export const familyLogin = pgTable("family_login", {
  familyId: uuid("family_id")
    .primaryKey()
    .references(() => family.id),
  /** Null until the family first chooses a password. */
  userId: uuid("user_id")
    .unique("family_login_user")
    .references(() => authUsers.id, { onDelete: "set null" }),
  invitedAt: at("invited_at"),
  passwordSetAt: at("password_set_at"),
  lastSignedInAt: at("last_signed_in_at"),
  closedAt: at("closed_at"),
});

export const familyLinkKind = pgEnum("family_link_kind", ["invite", "password"]);

/** One mailed link: only the hash of its token is kept. It works once, until `until`. */
export const familyLink = pgTable(
  "family_link",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => familyLogin.familyId),
    kind: familyLinkKind("kind").notNull(),
    tokenHash: text("token_hash").notNull().unique("family_link_token_hash"),
    until: at("until").notNull(),
    usedAt: at("used_at"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [index("family_link_family").on(t.familyId)],
);
