DROP INDEX "fee_plan_line_one_per_kind";--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD COLUMN "month_mask" smallint DEFAULT 1023 NOT NULL;--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD COLUMN "term" smallint;--> statement-breakpoint
CREATE UNIQUE INDEX "fee_plan_line_transport_area" ON "fee_plan_line" USING btree ("fee_plan_id","area_id") WHERE "fee_plan_line"."kind" = 'transport';--> statement-breakpoint
CREATE UNIQUE INDEX "fee_plan_line_one_per_kind" ON "fee_plan_line" USING btree ("fee_plan_id","kind") WHERE "fee_plan_line"."kind" = 'tuition';--> statement-breakpoint
UPDATE "fee_plan_line" SET "term" = 1 WHERE "charge_basis" = 'one_time';--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD CONSTRAINT "fee_plan_line_month_mask" CHECK ("fee_plan_line"."month_mask" between 0 and 1023);--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD CONSTRAINT "fee_plan_line_term" CHECK ("fee_plan_line"."term" between 1 and 3);--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD CONSTRAINT "fee_plan_line_term_basis" CHECK (("fee_plan_line"."charge_basis" = 'one_time') = ("fee_plan_line"."term" is not null));