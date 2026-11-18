ALTER TABLE "enrolment" ADD COLUMN "status_reason" text;--> statement-breakpoint
ALTER TABLE "enrolment" ADD COLUMN "status_effective_date" date;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_withdrawn_reason" CHECK ("enrolment"."status" <> 'withdrawn' or "enrolment"."status_reason" is not null);--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_status_dated" CHECK ("enrolment"."status" not in ('completed', 'withdrawn') or "enrolment"."status_effective_date" is not null);