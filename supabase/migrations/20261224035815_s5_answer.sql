ALTER TABLE "application" ADD COLUMN "health_allergies" text;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "health_medication" text;--> statement-breakpoint
-- Hand-written from here (keep when this file is generated again).
-- A mark of the coordinator moves a waiting form and its answer to another institution's year together (stage 5, task
-- 4.2), so the pair is checked when the save ends, as `enrolment_fee_plan_fk` is.
ALTER TABLE public.re_registration ALTER CONSTRAINT re_registration_application_fk DEFERRABLE INITIALLY DEFERRED;
