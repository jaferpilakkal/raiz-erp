import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { userProfile } from "./access";
import { enrolment } from "./admission";
import { document } from "./documents";
import { family } from "./family";
import { institution, ownYear } from "./masters";

// ---- Phase 2, fee collection (docs/data-model.md §10) ----

export const numberKind = pgEnum("number_kind", ["receipt", "credit_note"]);

/**
 * The last receipt or credit-note number issued per institution and academic year (ADR-027): the year the money is
 * received in, or the credit note is issued in, whichever year it is for. Made on first use and taken inside the
 * transaction that writes the payment, so numbers are gap-free and two collectors queue. It never goes down (trigger).
 */
export const numberCounter = pgTable(
  "number_counter",
  {
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    kind: numberKind("kind").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    last: integer("last").notNull(),
  },
  (t) => [
    ownYear("number_counter", t),
    primaryKey({ columns: [t.institutionId, t.kind, t.academicYearId] }),
    check("number_counter_last_positive", sql`${t.last} >= 1`),
  ],
);

/**
 * Every receipt and credit-note number an institution's documents have (stage 1, decision 8): written by the triggers of
 * `payment` and `refund` (`number_issued`), never changed, so two documents can never share one. The other institution
 * may have the same number.
 */
export const issuedNumber = pgTable(
  "issued_number",
  {
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    kind: numberKind("kind").notNull(),
    number: text("number").notNull(),
  },
  (t) => [primaryKey({ name: "issued_number_pk", columns: [t.institutionId, t.kind, t.number] })],
);

export const paymentMode = pgEnum("payment_mode", ["pos", "cash", "nomod", "account_transfer", "other", "cheque"]);
export const termEntryKind = pgEnum("term_entry_kind", ["payment", "cancellation", "carry_out", "carry_in", "refund"]);
export const printVia = pgEnum("print_via", ["print", "download", "email"]);

// ---- Paying online by Nomod (stage 4 PR 6, ADR-060) ----

export const payWhat = pgEnum("pay_what", ["month", "all"]);
export const onlineSource = pgEnum("online_payment_source", ["login", "link", "elsewhere"]);
export const onlineStatus = pgEnum("online_payment_status", ["waiting", "paid", "to_match", "matched", "paid_back"]);
export const onlineWhy = pgEnum("online_payment_why", [
  "amount",
  "above_pending",
  "not_ours",
  "not_ready",
  "twice",
  "no_charge",
]);

/**
 * One attempt to pay online, or one payment Nomod reports that Raiz did not ask for (`elsewhere`). Its id is the
 * reference sent to Nomod. It waits, then is `paid` (receipts for exactly what was asked) or goes `to_match`, from
 * where the office gives it to a student or pays it back (trigger). Never deleted. `amount_fils` is what was asked
 * (for `elsewhere`, what was paid); `paid_fils` what Nomod says was paid.
 */
export const onlinePayment = pgTable(
  "online_payment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    familyId: uuid("family_id").references(() => family.id),
    what: payWhat("what"),
    amountFils: integer("amount_fils").notNull(),
    paidFils: integer("paid_fils"),
    /** Every checkout is AED; only a payment made in Nomod itself could be anything else. */
    currency: text("currency").notNull().default("AED"),
    source: onlineSource("source").notNull(),
    status: onlineStatus("status").notNull().default("waiting"),
    /** Why it went to `to_match`, kept after the decision. */
    why: onlineWhy("why"),
    checkoutId: text("checkout_id").unique(),
    chargeId: text("charge_id"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    feeFils: integer("fee_fils"),
    /** The family's sign-in; no key, as `change_log`'s actor. */
    askedBy: uuid("asked_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    decidedBy: uuid("decided_by").references(() => userProfile.userId),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [
    unique("online_payment_id_institution").on(t.id, t.institutionId),
    // Nomod writes a charge's id as "ch_" and hex, or as a uuid: one charge is one payment, however it is written
    uniqueIndex("online_payment_charge_once").on(
      t.institutionId,
      sql`(replace(regexp_replace(lower(${t.chargeId}), '^ch_', ''), '-', ''))`,
    ),
    index("online_payment_institution_status").on(t.institutionId, t.status),
    check("online_payment_amount", sql`${t.amountFils} > 0 and (${t.paidFils} is null or ${t.paidFils} > 0)`),
    check("online_payment_fee", sql`${t.feeFils} >= 0`),
    check(
      "online_payment_paid",
      sql`(${t.status} = 'waiting') = (${t.paidAt} is null) and (${t.paidAt} is null) = (${t.paidFils} is null)`,
    ),
    check(
      "online_payment_why_kept",
      sql`(${t.why} is not null) = (${t.status} in ('to_match', 'matched', 'paid_back'))`,
    ),
    check(
      "online_payment_decided",
      sql`(${t.status} in ('matched', 'paid_back')) = (${t.decidedBy} is not null)
        and (${t.decidedBy} is null) = (${t.decidedAt} is null)`,
    ),
    check(
      "online_payment_asked",
      sql`case ${t.source}
        when 'login' then ${t.familyId} is not null and ${t.what} is not null
        when 'link' then ${t.familyId} is null and ${t.what} is not null
        else ${t.familyId} is null and ${t.what} is null
      end`,
    ),
  ],
);

/** What was asked for each child's year of an online payment; all of one institution. Insert-only. */
export const onlinePaymentPart = pgTable(
  "online_payment_part",
  {
    onlinePaymentId: uuid("online_payment_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    enrolmentId: uuid("enrolment_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    amount: integer("amount").notNull(),
  },
  (t) => [
    primaryKey({ name: "online_payment_part_pk", columns: [t.onlinePaymentId, t.enrolmentId] }),
    foreignKey({
      name: "online_payment_part_payment_fk",
      columns: [t.onlinePaymentId, t.institutionId],
      foreignColumns: [onlinePayment.id, onlinePayment.institutionId],
    }),
    foreignKey({
      name: "online_payment_part_enrolment_fk",
      columns: [t.enrolmentId, t.institutionId, t.academicYearId],
      foreignColumns: [enrolment.id, enrolment.institutionId, enrolment.academicYearId],
    }),
    check("online_payment_part_amount", sql`${t.amount} > 0 and ${t.amount} <= 9999999`),
  ],
);

/**
 * Each webhook event once, by Nomod's id. Nothing of its payload or its payer is kept. Insert-only. Also a checkout of
 * ours that Nomod calls expired or cancelled (`closed:<checkout id>`), which the daily run then leaves alone.
 */
export const nomodEvent = pgTable(
  "nomod_event",
  {
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    eventId: text("event_id").notNull(),
    type: text("type").notNull(),
    chargeId: text("charge_id"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ name: "nomod_event_pk", columns: [t.institutionId, t.eventId] })],
);

/** A payment link for one child's year (P12). Only the token's hash is kept. */
export const payLink = pgTable(
  "pay_link",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    enrolmentId: uuid("enrolment_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    what: payWhat("what").notNull(),
    until: timestamp("until", { withTimezone: true }).notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => userProfile.userId),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "pay_link_enrolment_fk",
      columns: [t.enrolmentId, t.institutionId, t.academicYearId],
      foreignColumns: [enrolment.id, enrolment.institutionId, enrolment.academicYearId],
    }),
  ],
);

/**
 * One payment received for an enrolment (ADR-026): never deleted, and only ever changed by setting the four
 * cancellation columns once (trigger). Whole dirhams; the VAT split is in fils (ADR-025).
 */
export const payment = pgTable(
  "payment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enrolmentId: uuid("enrolment_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    amount: integer("amount").notNull(),
    receivedOn: date("received_on").notNull(),
    mode: paymentMode("mode").notNull(),
    reference: text("reference"),
    note: text("note"),
    receiptNo: text("receipt_no").notNull(), // unique in its institution: payment_receipt_no_unique below, issued_number
    /** A carried-over payment from the sheet: keeps its original number, has no receipt document or VAT split. */
    imported: boolean("imported").notNull().default(false),
    beforeVatFils: integer("before_vat_fils"),
    vatFils: integer("vat_fils"),
    /** Who took it at the counter; empty for one paid online, which names its online payment instead. */
    createdBy: uuid("created_by").references(() => userProfile.userId),
    onlinePaymentId: uuid("online_payment_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: uuid("cancelled_by").references(() => userProfile.userId),
    cancelReason: text("cancel_reason"),
    creditNoteNo: text("credit_note_no"), // unique in its institution, with the refunds': issued_number
  },
  (t) => [
    foreignKey({
      name: "payment_enrolment_fk",
      columns: [t.enrolmentId, t.institutionId, t.academicYearId],
      foreignColumns: [enrolment.id, enrolment.institutionId, enrolment.academicYearId],
    }),
    foreignKey({
      name: "payment_online_payment_fk",
      columns: [t.onlinePaymentId, t.institutionId],
      foreignColumns: [onlinePayment.id, onlinePayment.institutionId],
    }),
    // one receipt for a child in an online payment
    unique("payment_online_once").on(t.onlinePaymentId, t.enrolmentId),
    check("payment_taken_by", sql`(${t.createdBy} is null) = (${t.onlinePaymentId} is not null)`),
    unique("payment_id_enrolment").on(t.id, t.enrolmentId),
    unique("payment_id_institution").on(t.id, t.institutionId),
    // a cancelled imported payment frees its sheet number for the corrected row (M16 Q8 A)
    uniqueIndex("payment_receipt_no_unique")
      .on(t.institutionId, t.receiptNo)
      .where(sql`not (${t.imported} and ${t.cancelledAt} is not null)`),
    check("payment_amount", sql`${t.amount} > 0 and ${t.amount} <= 9999999`),
    check("payment_received_on", sql`${t.receivedOn} <= (${t.createdAt} at time zone 'Asia/Dubai')::date`),
    check(
      "payment_reference",
      sql`${t.mode} = 'cash' or ${t.imported} or nullif(trim(${t.reference}), '') is not null`,
    ),
    check("payment_note", sql`${t.mode} <> 'other' or nullif(trim(${t.note}), '') is not null`),
    check(
      "payment_vat",
      sql`(${t.imported} and ${t.beforeVatFils} is null and ${t.vatFils} is null)
        or (not ${t.imported} and ${t.beforeVatFils} is not null and ${t.vatFils} is not null
          and ${t.beforeVatFils} + ${t.vatFils} = ${t.amount} * 100)`,
    ),
    check(
      "payment_cancelled_together",
      sql`(${t.cancelledAt} is null and ${t.cancelledBy} is null and ${t.cancelReason} is null and ${t.creditNoteNo} is null)
        or (${t.cancelledAt} is not null and ${t.cancelledBy} is not null and ${t.cancelReason} is not null
          and (${t.creditNoteNo} is not null) <> ${t.imported})`, // an imported one has no credit note of ours (M16 Q7)
    ),
  ],
);

/**
 * One refund of an overpaid term (M14, ADR-026): insert-only (trigger), never changed or deleted. Whole dirhams;
 * the VAT split is in fils (ADR-025). Its credit note comes from the institution's gap-free series (ADR-027).
 */
export const refund = pgTable(
  "refund",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enrolmentId: uuid("enrolment_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    term: smallint("term").notNull(),
    amount: integer("amount").notNull(),
    refundedOn: date("refunded_on").notNull(),
    mode: paymentMode("mode").notNull(),
    reference: text("reference"),
    reason: text("reason").notNull(),
    creditNoteNo: text("credit_note_no").notNull(), // unique in its institution: issued_number
    beforeVatFils: integer("before_vat_fils").notNull(),
    vatFils: integer("vat_fils").notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => userProfile.userId),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "refund_enrolment_fk",
      columns: [t.enrolmentId, t.institutionId, t.academicYearId],
      foreignColumns: [enrolment.id, enrolment.institutionId, enrolment.academicYearId],
    }),
    unique("refund_id_enrolment").on(t.id, t.enrolmentId),
    unique("refund_id_institution").on(t.id, t.institutionId),
    check("refund_term", sql`${t.term} between 1 and 3`),
    check("refund_amount", sql`${t.amount} > 0 and ${t.amount} <= 9999999`),
    check("refund_reference", sql`${t.mode} = 'cash' or nullif(trim(${t.reference}), '') is not null`),
    check("refund_reason", sql`nullif(trim(${t.reason}), '') is not null`),
    check("refund_vat", sql`${t.beforeVatFils} + ${t.vatFils} = ${t.amount} * 100`),
  ],
);

export const refundRequestStatus = pgEnum("refund_request_status", ["pending", "approved", "declined"]);

/**
 * An officer's request to refund a term's overpaid money (the owner, 8 Dec 2026; data-model §12): whoever holds
 * `fee.refund` approves it, which makes the refund in the same transaction and links it here, or declines it with a
 * reason. One pending request per enrolment and term. Not a money record: it changes once, when it is decided.
 */
export const refundRequest = pgTable(
  "refund_request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enrolmentId: uuid("enrolment_id").notNull(),
    /** The enrolment's institution and year, copied by `requestRefund`: the approvers' list is scoped by the institution. */
    institutionId: uuid("institution_id").notNull(),
    academicYearId: uuid("academic_year_id").notNull(),
    term: smallint("term").notNull(),
    amount: integer("amount").notNull(),
    reason: text("reason").notNull(),
    requestedBy: uuid("requested_by")
      .notNull()
      .references(() => userProfile.userId),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    status: refundRequestStatus("status").notNull().default("pending"),
    decidedBy: uuid("decided_by").references(() => userProfile.userId),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    declineReason: text("decline_reason"),
    refundId: uuid("refund_id"),
  },
  (t) => [
    foreignKey({
      name: "refund_request_enrolment_fk",
      columns: [t.enrolmentId, t.institutionId, t.academicYearId],
      foreignColumns: [enrolment.id, enrolment.institutionId, enrolment.academicYearId],
    }),
    // an approved request can only name a refund of its own enrolment
    foreignKey({
      name: "refund_request_refund_fk",
      columns: [t.refundId, t.enrolmentId],
      foreignColumns: [refund.id, refund.enrolmentId],
    }),
    uniqueIndex("refund_request_one_pending")
      .on(t.enrolmentId, t.term)
      .where(sql`${t.status} = 'pending'`),
    index("refund_request_institution_status").on(t.institutionId, t.status),
    check("refund_request_term", sql`${t.term} between 1 and 3`),
    check("refund_request_amount", sql`${t.amount} > 0 and ${t.amount} <= 9999999`),
    check("refund_request_reason", sql`nullif(trim(${t.reason}), '') is not null`),
    // pending: nothing decided; approved: who, when and the refund; declined: who, when and why, no refund
    check(
      "refund_request_decision",
      sql`case ${t.status}
        when 'pending' then ${t.decidedBy} is null and ${t.decidedAt} is null and ${t.refundId} is null and ${t.declineReason} is null
        when 'approved' then ${t.decidedBy} is not null and ${t.decidedAt} is not null and ${t.refundId} is not null and ${t.declineReason} is null
        else ${t.decidedBy} is not null and ${t.decidedAt} is not null and ${t.refundId} is null and nullif(trim(${t.declineReason}), '') is not null
      end`,
    ),
  ],
);

/**
 * The money held against each term, signed; the paid amount of a term is the sum of its entries. Insert-only (trigger).
 * When a transaction ends, a child's entries are exactly what their payments, refunds and carries say (`fee_sums_broken`).
 */
export const termEntry = pgTable(
  "term_entry",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enrolmentId: uuid("enrolment_id")
      .notNull()
      .references(() => enrolment.id),
    term: smallint("term").notNull(),
    amount: integer("amount").notNull(),
    kind: termEntryKind("kind").notNull(),
    paymentId: uuid("payment_id"),
    refundId: uuid("refund_id"),
    /** One id shared by a carry_out and its carry_in (M14); a carry has no table of its own. */
    carryId: uuid("carry_id"),
    createdBy: uuid("created_by").references(() => userProfile.userId),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("term_entry_enrolment_term").on(t.enrolmentId, t.term),
    // an entry can only belong to its own student's payment
    foreignKey({
      name: "term_entry_payment_fk",
      columns: [t.paymentId, t.enrolmentId],
      foreignColumns: [payment.id, payment.enrolmentId],
    }),
    check("term_entry_term", sql`${t.term} between 1 and 3`),
    check("term_entry_amount", sql`${t.amount} <> 0`),
    check("term_entry_taken_by", sql`${t.createdBy} is not null or ${t.kind} = 'payment'`),
    foreignKey({
      name: "term_entry_refund_fk",
      columns: [t.refundId, t.enrolmentId],
      foreignColumns: [refund.id, refund.enrolmentId],
    }),
    // each kind names exactly its own key
    check(
      "term_entry_key",
      sql`(${t.kind} in ('payment', 'cancellation') and ${t.paymentId} is not null and ${t.refundId} is null and ${t.carryId} is null)
        or (${t.kind} = 'refund' and ${t.refundId} is not null and ${t.paymentId} is null and ${t.carryId} is null)
        or (${t.kind} in ('carry_out', 'carry_in') and ${t.carryId} is not null and ${t.paymentId} is null and ${t.refundId} is null)`,
    ),
    // a carry is one out and one in
    uniqueIndex("term_entry_carry_kind")
      .on(t.carryId, t.kind)
      .where(sql`${t.carryId} is not null`),
    // a refund is one entry
    uniqueIndex("term_entry_refund_once")
      .on(t.refundId)
      .where(sql`${t.refundId} is not null`),
  ],
);

/**
 * Every print, download or email of a document; the first is the original, later ones say COPY. Insert-only. A member of
 * staff (`printed_by`) or a family (`family_id`), never both; neither means the system mailed it.
 */
export const documentPrint = pgTable(
  "document_print",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => document.id),
    via: printVia("via").notNull(),
    printedBy: uuid("printed_by").references(() => userProfile.userId),
    familyId: uuid("family_id").references(() => family.id),
    printedAt: timestamp("printed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("document_print_by_one", sql`${t.printedBy} is null or ${t.familyId} is null`)],
);

/**
 * One row per save of a student's fee lines or discounts (M13): `summary` says what changed; `note` is the reason,
 * required by the workflow once payments started. `fee_plan_version` is the version the save produced. Insert-only.
 */
export const feeChangeNote = pgTable(
  "fee_change_note",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enrolmentId: uuid("enrolment_id")
      .notNull()
      .references(() => enrolment.id),
    feePlanVersion: integer("fee_plan_version").notNull(),
    summary: text("summary").notNull(),
    note: text("note"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => userProfile.userId),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("fee_change_note_enrolment_created").on(t.enrolmentId, t.createdAt)],
);
