import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgEnum,
  pgSchema,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { student } from "./admission";

const authUsers = pgSchema("auth").table("users", { id: uuid("id").primaryKey() });

const at = (name: string) => timestamp(name, { withTimezone: true });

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

/**
 * How far a family has read its bell (P9), as `bell_read` for staff: the items are worked out from the records. Not
 * audited: reading is not a change to a record.
 */
export const familyBellRead = pgTable("family_bell_read", {
  familyId: uuid("family_id")
    .primaryKey()
    .references(() => family.id, { onDelete: "cascade" }),
  readTo: at("read_to").notNull(),
});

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
  /** "Invite all" (P11): an invitation waits to be sent, the oldest first. */
  inviteQueuedAt: at("invite_queued_at"),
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

export const familyRequestAbout = pgEnum("family_request_about", ["contacts", "health"]);
export const familyRequestOutcome = pgEnum("family_request_outcome", ["answered", "declined", "taken_back", "closed"]);

/** What a family asks the office to change (P3, P11; gap 7): ended once, never deleted (triggers), as a transport request. */
export const familyRequest = pgTable(
  "family_request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => family.id),
    /** Whose health; contacts are the family's, so none. */
    studentId: uuid("student_id").references(() => student.id),
    about: familyRequestAbout("about").notNull(),
    ask: text("ask").notNull(),
    askedBy: uuid("asked_by").notNull(),
    askedAt: at("asked_at").notNull().defaultNow(),
    /** Null while it waits. */
    outcome: familyRequestOutcome("outcome"),
    answerReason: text("answer_reason"),
    answeredBy: uuid("answered_by"),
    answeredAt: at("answered_at"),
  },
  (t) => [
    // one waiting about the same thing: a family's contacts, a child's health
    uniqueIndex("family_request_contacts_waiting")
      .on(t.familyId)
      .where(sql`${t.outcome} is null and ${t.about} = 'contacts'`),
    uniqueIndex("family_request_health_waiting")
      .on(t.studentId)
      .where(sql`${t.outcome} is null and ${t.about} = 'health'`),
    check("family_request_child", sql`(${t.about} = 'health') = (${t.studentId} is not null)`),
    check("family_request_ask", sql`trim(${t.ask}) <> '' and char_length(${t.ask}) <= 1000`),
    // the night a school year ends closes what still waits, and nobody did it
    check(
      "family_request_answered",
      sql`num_nonnulls(${t.outcome}, ${t.answeredBy}, ${t.answeredAt}) = any (case when ${t.outcome} = 'closed' then array[2, 3] else array[0, 3] end) and (${t.outcome} is null) = (${t.answeredAt} is null)`,
    ),
    check(
      "family_request_answer_reason",
      sql`(${t.outcome} is not distinct from 'declined') = (coalesce(trim(${t.answerReason}), '') <> '')`,
    ),
  ],
);
