import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { userProfile } from "./access";
import { payment, paymentMode, refund } from "./collection";
import { staffMember } from "./hr";
import { institution } from "./masters";

// ---- M17, the Accounts portal: full double-entry books per institution (plan M17, ADR-042) ----
// Amounts are integer fils. The rules the tables cannot say are triggers in the migration: two equal sides per entry,
// rows that never change, closed days and months, an open item that cannot pass zero.

const fils = (name: string) => bigint(name, { mode: "number" });
const notBlank = (col: AnyPgColumn) => sql`nullif(trim(${col}), '') is not null`;

/** An institution's books, from the day they start. No row: nothing posts yet. */
export const books = pgTable(
  "books",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .unique()
      .references(() => institution.id),
    goLive: date("go_live").notNull(),
    /** The month its financial year starts in, on the 1st (DR-81). The one thing here that may change. */
    yearMonth: smallint("year_month").notNull().default(4),
    startedBy: uuid("started_by")
      .notNull()
      .references(() => userProfile.userId),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("books_year_month", sql`${t.yearMonth} between 1 and 12`)],
);

// in the order the reports list them
export const bookAccountType = pgEnum("book_account_type", [
  "cash",
  "bank",
  "petty_cash",
  "waiting",
  "to_check",
  "owed_to",
  "owed_by",
  "own",
  "income",
  "expense",
]);

/**
 * The accounts list (remaining-portals §2.3). Raiz's own accounts are made with the institution (trigger) and found by
 * `key`, so a new name never breaks a posting; the rest are added in Setup. One is switched off, never deleted (trigger).
 */
export const bookAccount = pgTable(
  "book_account",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    type: bookAccountType("type").notNull(),
    key: text("key"),
    name: text("name").notNull(),
    /** Every line names an open item: who owes it, which payment it is. */
    byItem: boolean("by_item").notNull().default(false),
    /** The person who keeps a petty-cash box, as its name was typed; `holderId` is who that is in the people list. */
    holder: text("holder"),
    holderId: uuid("holder_id"),
    sort: smallint("sort").notNull().default(1000),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("book_account_id_institution").on(t.id, t.institutionId),
    unique("book_account_key").on(t.institutionId, t.key),
    // an income and an expense category may share a name (§2.5)
    uniqueIndex("book_account_name").on(
      t.institutionId,
      sql`(case ${t.type} when 'income' then 1 when 'expense' then 2 else 0 end)`,
      sql`lower(${t.name})`,
    ),
    check("book_account_named", notBlank(t.name)),
    check("book_account_holder", sql`(${t.type} = 'petty_cash') = (${t.holder} is not null)`),
    foreignKey({
      name: "book_account_holder_fk",
      columns: [t.holderId, t.institutionId],
      foreignColumns: [bookParty.id, bookParty.institutionId],
    }),
    check("book_account_holder_id", sql`${t.holderId} is null or ${t.type} = 'petty_cash'`),
    check("book_account_cash", sql`(${t.type} = 'cash') = (${t.key} is not distinct from 'cash')`),
  ],
);

export const bookPartyKind = pgEnum("book_party_kind", ["outside", "director", "staff", "institution"]);

/**
 * Who owes the school or is owed by it. One list for suppliers, customers and whoever gave or holds a deposit
 * (`outside`), so a name is typed once. Staff and the other institution take their name from their own record.
 * Never deleted, and it keeps its kind and institution (trigger); a name put right stays in the change log.
 */
export const bookParty = pgTable(
  "book_party",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    kind: bookPartyKind("kind").notNull(),
    name: text("name"),
    staffId: uuid("staff_id").references(() => staffMember.id),
    otherId: uuid("other_id").references(() => institution.id),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("book_party_id_institution").on(t.id, t.institutionId),
    uniqueIndex("book_party_name").on(t.institutionId, sql`lower(${t.name})`),
    // one that takes new entries; HR's first join can give a person a second, switched off, with what it was owed (DR-58)
    uniqueIndex("book_party_staff")
      .on(t.institutionId, t.staffId)
      .where(sql`${t.isActive}`),
    unique("book_party_other").on(t.institutionId, t.otherId),
    check(
      "book_party_who",
      sql`case ${t.kind}
        when 'staff' then ${t.staffId} is not null and ${t.otherId} is null and ${t.name} is null
        when 'institution' then ${t.otherId} is not null and ${t.otherId} <> ${t.institutionId} and ${t.staffId} is null and ${t.name} is null
        else ${notBlank(t.name)} and ${t.staffId} is null and ${t.otherId} is null
      end`,
    ),
  ],
);

/**
 * One thing still open: a bill, a person's debt, a deposit, a payment on its way to the bank, an amount to check, a
 * cash difference. Its balance is the sum of the lines that name it and never passes zero (trigger). Only `note` changes.
 */
export const bookItem = pgTable(
  "book_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    accountId: uuid("account_id").notNull(),
    partyId: uuid("party_id"),
    /** 1: owed to the school (its lines add up to more than zero); -1: owed by it. */
    side: smallint("side").notNull(),
    what: text("what").notNull(),
    openedOn: date("opened_on").notNull(),
    dueOn: date("due_on"),
    reference: text("reference"),
    note: text("note"),
    paymentId: uuid("payment_id"),
    refundId: uuid("refund_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "book_item_account_fk",
      columns: [t.accountId, t.institutionId],
      foreignColumns: [bookAccount.id, bookAccount.institutionId],
    }),
    foreignKey({
      name: "book_item_party_fk",
      columns: [t.partyId, t.institutionId],
      foreignColumns: [bookParty.id, bookParty.institutionId],
    }),
    // the same institution's payment or refund, never the other's
    foreignKey({
      name: "book_item_payment_fk",
      columns: [t.paymentId, t.institutionId],
      foreignColumns: [payment.id, payment.institutionId],
    }),
    foreignKey({
      name: "book_item_refund_fk",
      columns: [t.refundId, t.institutionId],
      foreignColumns: [refund.id, refund.institutionId],
    }),
    unique("book_item_id_account").on(t.id, t.accountId, t.institutionId),
    unique("book_item_id_institution").on(t.id, t.institutionId),
    index("book_item_account").on(t.accountId),
    index("book_item_party").on(t.partyId),
    index("book_item_payment").on(t.paymentId),
    index("book_item_refund").on(t.refundId),
    check("book_item_side", sql`${t.side} in (1, -1)`),
    check("book_item_what", notBlank(t.what)),
  ],
);

export const bookEntryKind = pgEnum("book_entry_kind", [
  // the forms (A2)
  "expense",
  "pay_bill",
  "transfer",
  "to_person",
  "repay_person",
  "from_supplier",
  "deposit_paid",
  "deposit_return",
  "paid_for_other",
  "other_income",
  "receive_owed",
  "from_person",
  "deposit_back",
  "deposit_taken",
  "settle",
  "bill",
  "income_later",
  "person_paid",
  "bank_charge",
  "bank_interest",
  "vat_paid",
  "vat_refunded",
  "adjustment",
  "reversal",
  // what Raiz posts by itself
  "opening",
  "fee",
  "fee_cancel",
  "refund",
  "account_choice",
  "cash_difference",
  "paid_by_other", // the other half of paid_for_other, in the books of the institution it was paid for
  "transfer_in", // the other half of a transfer between the institutions
  "salary",
  "advance",
  "salary_paid",
]);

/** One event in the books. Never changed or deleted (trigger): a mistake is reversed by a new entry. */
export const bookEntry = pgTable(
  "book_entry",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    kind: bookEntryKind("kind").notNull(),
    /** The day it counts on: the payment date, or for what is only owed the day it is in the books. */
    entryDate: date("entry_date").notNull(),
    /** The date on the invoice or the bill, as typed; null where there is none. */
    invoiceDate: date("invoice_date"),
    /** The day it counts on by invoice date: in a closed month, the first open day after it. Written by the trigger. */
    invoiceCountsOn: date("invoice_counts_on"),
    /** Its own day was closed already, so it counts on the day it was recorded (§2.2). */
    late: boolean("late").notNull().default(false),
    what: text("what").notNull(),
    partyId: uuid("party_id"),
    purchasedFrom: text("purchased_from"),
    note: text("note"),
    // a bill's figures as typed; the lines hold what they come to
    beforeVatFils: fils("before_vat_fils"),
    vatFils: fils("vat_fils"),
    deductionFils: fils("deduction_fils"),
    deductionReason: text("deduction_reason"),
    extraFils: fils("extra_fils"),
    extraReason: text("extra_reason"),
    billPath: text("bill_path"),
    paymentId: uuid("payment_id"),
    refundId: uuid("refund_id"),
    reversesId: uuid("reverses_id").unique(),
    /** One event in both institutions' books: the id of the half written first, on both halves. */
    pairId: uuid("pair_id").references((): AnyPgColumn => bookEntry.id),
    /** Written here by the other institution, which this one's dashboard asks to look at (`bookEntryCheck`). */
    byOther: boolean("by_other").notNull().default(false),
    /** Empty only for a fee that was paid online: nobody on the staff took it. */
    createdBy: uuid("created_by").references(() => userProfile.userId),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("book_entry_id_institution").on(t.id, t.institutionId),
    check("book_entry_taken_by", sql`${t.createdBy} is not null or ${t.kind} = 'fee'`),
    foreignKey({
      name: "book_entry_party_fk",
      columns: [t.partyId, t.institutionId],
      foreignColumns: [bookParty.id, bookParty.institutionId],
    }),
    foreignKey({
      name: "book_entry_payment_fk",
      columns: [t.paymentId, t.institutionId],
      foreignColumns: [payment.id, payment.institutionId],
    }),
    foreignKey({
      name: "book_entry_refund_fk",
      columns: [t.refundId, t.institutionId],
      foreignColumns: [refund.id, refund.institutionId],
    }),
    foreignKey({
      name: "book_entry_reverses_fk",
      columns: [t.reversesId, t.institutionId],
      foreignColumns: [t.id, t.institutionId],
    }),
    index("book_entry_institution_date").on(t.institutionId, t.entryDate),
    unique("book_entry_pair").on(t.pairId, t.institutionId),
    // a payment, its cancel, its account and a refund each post once
    uniqueIndex("book_entry_payment_once")
      .on(t.paymentId, t.kind)
      .where(sql`${t.paymentId} is not null`),
    uniqueIndex("book_entry_refund_once")
      .on(t.refundId, t.kind)
      .where(sql`${t.refundId} is not null`),
    check("book_entry_what", notBlank(t.what)),
    check("book_entry_reversal", sql`(${t.kind} = 'reversal') = (${t.reversesId} is not null)`),
    check(
      "book_entry_source",
      sql`case
        when ${t.kind} in ('fee', 'fee_cancel') then ${t.paymentId} is not null and ${t.refundId} is null
        when ${t.kind} = 'refund' then ${t.refundId} is not null and ${t.paymentId} is null
        when ${t.kind} = 'account_choice' then (${t.paymentId} is null) <> (${t.refundId} is null)
        else ${t.paymentId} is null and ${t.refundId} is null
      end`,
    ),
    check("book_entry_note", sql`${t.kind} <> 'adjustment' or ${notBlank(t.note)}`),
    // all four or none: a comparison with null would pass a check
    check(
      "book_entry_bill",
      sql`num_nonnulls(${t.beforeVatFils}, ${t.vatFils}, ${t.deductionFils}, ${t.extraFils}) in (0, 4)
        and (${t.beforeVatFils} is null or (${t.beforeVatFils} > 0 and ${t.vatFils} >= 0 and ${t.deductionFils} >= 0 and ${t.extraFils} >= 0))`,
    ),
    check(
      "book_entry_bill_reasons",
      sql`(coalesce(${t.deductionFils}, 0) > 0) = (${t.deductionReason} is not null)
        and (coalesce(${t.extraFils}, 0) > 0) = (${t.extraReason} is not null)`,
    ),
  ],
);

/** Somebody here has looked at what the other institution entered in these books. It changes no figure. */
export const bookEntryCheck = pgTable(
  "book_entry_check",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    entryId: uuid("entry_id").notNull().unique(),
    checkedBy: uuid("checked_by")
      .notNull()
      .references(() => userProfile.userId),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "book_entry_check_entry_fk",
      columns: [t.entryId, t.institutionId],
      foreignColumns: [bookEntry.id, bookEntry.institutionId],
    }),
  ],
);

/** One side of an entry: plus is where the money or value went, minus where it came from. */
export const bookLine = pgTable(
  "book_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entryId: uuid("entry_id").notNull(),
    institutionId: uuid("institution_id").notNull(),
    accountId: uuid("account_id").notNull(),
    itemId: uuid("item_id"),
    amountFils: fils("amount_fils").notNull(),
  },
  (t) => [
    foreignKey({
      name: "book_line_entry_fk",
      columns: [t.entryId, t.institutionId],
      foreignColumns: [bookEntry.id, bookEntry.institutionId],
    }),
    foreignKey({
      name: "book_line_account_fk",
      columns: [t.accountId, t.institutionId],
      foreignColumns: [bookAccount.id, bookAccount.institutionId],
    }),
    // an item's lines are on the item's own account
    foreignKey({
      name: "book_line_item_fk",
      columns: [t.itemId, t.accountId, t.institutionId],
      foreignColumns: [bookItem.id, bookItem.accountId, bookItem.institutionId],
    }),
    unique("book_line_id_account").on(t.id, t.accountId),
    index("book_line_entry").on(t.entryId),
    index("book_line_account").on(t.accountId),
    index("book_line_item").on(t.itemId),
    check("book_line_amount", sql`${t.amountFils} <> 0`),
  ],
);

/**
 * Money set aside in the cash box or a bank account, from a day on: the school's own, and not to be spent. Each row is
 * the whole amount from its day (none: 0) until the next; a change is a new row (trigger).
 */
export const bookSetAside = pgTable(
  "book_set_aside",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    accountId: uuid("account_id").notNull(),
    amountFils: fils("amount_fils").notNull(),
    fromDay: date("from_day").notNull(),
    note: text("note").notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => userProfile.userId),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "book_set_aside_account_fk",
      columns: [t.accountId, t.institutionId],
      foreignColumns: [bookAccount.id, bookAccount.institutionId],
    }),
    index("book_set_aside_from").on(t.accountId, t.fromDay),
    check("book_set_aside_amount", sql`${t.amountFils} >= 0`),
    check("book_set_aside_note", notBlank(t.note)),
  ],
);

/** A closed day: nothing that moves money can be dated in it. Days close in order (triggers), none before it has come. */
export const dayClose = pgTable(
  "day_close",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    day: date("day").notNull(),
    closedBy: uuid("closed_by")
      .notNull()
      .references(() => userProfile.userId),
    closedAt: timestamp("closed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("day_close_once").on(t.institutionId, t.day),
    unique("day_close_id_institution").on(t.id, t.institutionId),
    check("day_close_come", sql`${t.day} <= (${t.closedAt} at time zone 'Asia/Dubai')::date`),
  ],
);

/**
 * A count that does not match, sent to the super admin, who alone closes such a day: the form as it was typed. It is a
 * proposal: closing the day works everything out again. The newest of a day still open is the one that waits.
 */
export const dayCount = pgTable(
  "day_count",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    day: date("day").notNull(),
    counted: jsonb("counted").notNull(),
    sentBy: uuid("sent_by")
      .notNull()
      .references(() => userProfile.userId),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("day_count_day").on(t.institutionId, t.day),
    check("day_count_come", sql`${t.day} <= (${t.sentAt} at time zone 'Asia/Dubai')::date`),
  ],
);

/** What a cash or petty-cash box should have held when its day closed, and what was counted in it. */
export const dayCloseBox = pgTable(
  "day_close_box",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    dayCloseId: uuid("day_close_id").notNull(),
    accountId: uuid("account_id").notNull(),
    expectedFils: fils("expected_fils").notNull(),
    countedFils: fils("counted_fils").notNull(),
    reason: text("reason"),
  },
  (t) => [
    foreignKey({
      name: "day_close_box_day_fk",
      columns: [t.dayCloseId, t.institutionId],
      foreignColumns: [dayClose.id, dayClose.institutionId],
    }),
    foreignKey({
      name: "day_close_box_account_fk",
      columns: [t.accountId, t.institutionId],
      foreignColumns: [bookAccount.id, bookAccount.institutionId],
    }),
    unique("day_close_box_once").on(t.dayCloseId, t.accountId),
    check("day_close_box_reason", sql`(${t.countedFils} <> ${t.expectedFils}) = (${t.reason} is not null)`),
  ],
);

/** What a collector handed over, cash or the card machine's day total, beside their receipts. It books nothing. */
export const dayCloseCollector = pgTable(
  "day_close_collector",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    dayCloseId: uuid("day_close_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userProfile.userId),
    mode: paymentMode("mode").notNull(),
    receiptsFils: fils("receipts_fils").notNull(),
    handedFils: fils("handed_fils").notNull(),
  },
  (t) => [
    foreignKey({
      name: "day_close_collector_day_fk",
      columns: [t.dayCloseId, t.institutionId],
      foreignColumns: [dayClose.id, dayClose.institutionId],
    }),
    unique("day_close_collector_once").on(t.dayCloseId, t.userId, t.mode),
  ],
);

/**
 * A payment, refund or cancelled receipt that is not right, by its entry: the collector and the admins see it until a
 * note settles it, or its receipt is cancelled. Only the settling is written later (trigger).
 */
export const receiptFlag = pgTable(
  "receipt_flag",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    entryId: uuid("entry_id").notNull().unique(),
    note: text("note").notNull(),
    flaggedBy: uuid("flagged_by")
      .notNull()
      .references(() => userProfile.userId),
    flaggedAt: timestamp("flagged_at", { withTimezone: true }).notNull().defaultNow(),
    settledNote: text("settled_note"),
    settledBy: uuid("settled_by").references(() => userProfile.userId),
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: "receipt_flag_entry_fk",
      columns: [t.entryId, t.institutionId],
      foreignColumns: [bookEntry.id, bookEntry.institutionId],
    }),
    check("receipt_flag_note", notBlank(t.note)),
    check(
      "receipt_flag_settled",
      sql`num_nonnulls(${t.settledNote}, ${t.settledBy}, ${t.settledAt}) in (0, 3) and (${t.settledNote} is null or ${notBlank(t.settledNote)})`,
    ),
  ],
);

/**
 * A closed month, by its first day: nothing at all can be dated in it. Months close in order, each after its own days
 * (triggers) and once it is over. Never opened again.
 */
export const monthClose = pgTable(
  "month_close",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    month: date("month").notNull(),
    closedBy: uuid("closed_by")
      .notNull()
      .references(() => userProfile.userId),
    closedAt: timestamp("closed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("month_close_once").on(t.institutionId, t.month),
    check("month_close_first_day", sql`extract(day from ${t.month}) = 1`),
    check(
      "month_close_over",
      sql`(${t.month} + interval '1 month')::date <= (${t.closedAt} at time zone 'Asia/Dubai')::date`,
    ),
  ],
);

/**
 * The months a VAT payment or refund settled (§2.5 point 9): closed ones only, each by one entry. A reversal of that
 * entry frees them, to be settled again.
 */
export const vatSettledMonth = pgTable(
  "vat_settled_month",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    month: date("month").notNull(),
    entryId: uuid("entry_id").notNull(),
    /** The reversal of `entryId`. */
    freedBy: uuid("freed_by"),
  },
  (t) => [
    foreignKey({
      name: "vat_settled_month_closed_fk",
      columns: [t.institutionId, t.month],
      foreignColumns: [monthClose.institutionId, monthClose.month],
    }),
    foreignKey({
      name: "vat_settled_month_entry_fk",
      columns: [t.entryId, t.institutionId],
      foreignColumns: [bookEntry.id, bookEntry.institutionId],
    }),
    foreignKey({
      name: "vat_settled_month_freed_fk",
      columns: [t.freedBy, t.institutionId],
      foreignColumns: [bookEntry.id, bookEntry.institutionId],
    }),
    uniqueIndex("vat_settled_month_once")
      .on(t.institutionId, t.month)
      .where(sql`${t.freedBy} is null`),
    index("vat_settled_month_entry").on(t.entryId),
  ],
);

/** A bank account's match with its statement for one month (A8). Once finished it never changes (trigger). */
export const bankMatch = pgTable(
  "bank_match",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    accountId: uuid("account_id").notNull(),
    month: date("month").notNull(),
    /** The statement's closing balance, which the ticked lines came to when it was finished. */
    statementFils: fils("statement_fils"),
    finishedBy: uuid("finished_by").references(() => userProfile.userId),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: "bank_match_account_fk",
      columns: [t.accountId, t.institutionId],
      foreignColumns: [bookAccount.id, bookAccount.institutionId],
    }),
    unique("bank_match_once").on(t.accountId, t.month),
    unique("bank_match_id_account").on(t.id, t.accountId, t.institutionId),
    check("bank_match_first_day", sql`extract(day from ${t.month}) = 1`),
    check("bank_match_finished", sql`num_nonnulls(${t.statementFils}, ${t.finishedBy}, ${t.finishedAt}) in (0, 3)`),
  ],
);

/** A line of the books that the statement shows: ticked once, in one month. The unticked stay for the next month. */
export const bankMatchLine = pgTable(
  "bank_match_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institutionId: uuid("institution_id").notNull(),
    matchId: uuid("match_id").notNull(),
    accountId: uuid("account_id").notNull(),
    lineId: uuid("line_id").notNull().unique(),
  },
  (t) => [
    // the match's own account, and a line of that account
    foreignKey({
      name: "bank_match_line_match_fk",
      columns: [t.matchId, t.accountId, t.institutionId],
      foreignColumns: [bankMatch.id, bankMatch.accountId, bankMatch.institutionId],
    }),
    foreignKey({
      name: "bank_match_line_line_fk",
      columns: [t.lineId, t.accountId],
      foreignColumns: [bookLine.id, bookLine.accountId],
    }),
    index("bank_match_line_match").on(t.matchId),
  ],
);
