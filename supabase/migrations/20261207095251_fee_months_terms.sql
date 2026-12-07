ALTER TABLE "fee_type" ADD COLUMN "month_mask" smallint DEFAULT 1023 NOT NULL;--> statement-breakpoint
ALTER TABLE "fee_type" ADD COLUMN "term" smallint;--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD COLUMN "month_amounts" integer[];--> statement-breakpoint
-- existing one-time fee types fall in Term 1, as their lines always have (ADR-038)
UPDATE "fee_type" SET "term" = 1 WHERE "charge_basis" = 'one_time';--> statement-breakpoint
ALTER TABLE "fee_type" ADD CONSTRAINT "fee_type_month_mask" CHECK ("fee_type"."month_mask" between 1 and 1023);--> statement-breakpoint
ALTER TABLE "fee_type" ADD CONSTRAINT "fee_type_months_monthly" CHECK ("fee_type"."charge_basis" = 'monthly' or "fee_type"."month_mask" = 1023);--> statement-breakpoint
ALTER TABLE "fee_type" ADD CONSTRAINT "fee_type_term" CHECK ("fee_type"."term" between 1 and 3);--> statement-breakpoint
ALTER TABLE "fee_type" ADD CONSTRAINT "fee_type_term_basis" CHECK (("fee_type"."charge_basis" = 'one_time') = ("fee_type"."term" is not null));--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD CONSTRAINT "fee_plan_line_month_amounts" CHECK ("fee_plan_line"."month_amounts" is null or (array_ndims("fee_plan_line"."month_amounts") = 1 and cardinality("fee_plan_line"."month_amounts") = 10 and 0 <= all("fee_plan_line"."month_amounts")));