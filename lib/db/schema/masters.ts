import { sql } from "drizzle-orm";
import { boolean, date, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const academicYear = pgTable(
  "academic_year",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    label: text("label").notNull().unique(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    isCurrent: boolean("is_current").notNull().default(false),
  },
  (t) => [
    uniqueIndex("academic_year_one_current")
      .on(t.isCurrent)
      .where(sql`${t.isCurrent}`),
  ],
);

export const institution = pgTable("institution", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  shortCode: text("short_code").notNull().unique(),
  tradeLicenceNo: text("trade_licence_no"),
  address: text("address"),
  logoPath: text("logo_path"),
  letterheadPath: text("letterhead_path"),
  isMain: boolean("is_main").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
});
