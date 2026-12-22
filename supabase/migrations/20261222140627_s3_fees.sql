CREATE TYPE "public"."transport_check" AS ENUM('address', 'next_year');--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "transport_check" "transport_check";--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "transport_check_on" date;--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD COLUMN "skipped_mask" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "transport_note" ADD COLUMN "follows" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_transport_check" CHECK (("enrolment"."transport_check" is null) = ("enrolment"."transport_check_on" is null));--> statement-breakpoint
ALTER TABLE "fee_plan_line" ADD CONSTRAINT "fee_plan_line_skipped" CHECK ("fee_plan_line"."skipped_mask" >= 0 and ("fee_plan_line"."skipped_mask" = 0 or "fee_plan_line"."kind" = 'transport'));