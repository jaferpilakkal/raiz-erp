import { sql } from "drizzle-orm";
import { check, integer, pgEnum, pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { academicYear, institution } from "./masters";

// ---- Phase 2, fee collection (docs/data-model.md §10) ----

export const numberKind = pgEnum("number_kind", ["receipt", "credit_note"]);

/**
 * The last receipt or credit-note number issued per institution and academic year (ADR-027). Made on first use and
 * taken inside the transaction that writes the payment, so numbers are gap-free and two collectors queue.
 */
export const numberCounter = pgTable(
  "number_counter",
  {
    institutionId: uuid("institution_id")
      .notNull()
      .references(() => institution.id),
    kind: numberKind("kind").notNull(),
    academicYearId: uuid("academic_year_id")
      .notNull()
      .references(() => academicYear.id),
    last: integer("last").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.institutionId, t.kind, t.academicYearId] }),
    check("number_counter_last_positive", sql`${t.last} >= 1`),
  ],
);
