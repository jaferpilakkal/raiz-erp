CREATE TYPE "public"."re_registration_answer" AS ENUM('re_register', 'not_coming_back');--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'rereg_open';--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'rereg_reminder';--> statement-breakpoint
CREATE TABLE "re_registration" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"stays_by" uuid,
	"stays_at" timestamp with time zone,
	"stays_note" text,
	"asked_at" timestamp with time zone,
	"answer" "re_registration_answer",
	"reason" text,
	"said_so" text,
	"answered_by" uuid,
	"answered_at" timestamp with time zone,
	"application_id" uuid,
	"changed" text[],
	"held_address" text,
	"held_pin_lat" double precision,
	"held_pin_lng" double precision,
	"mail_queued_at" timestamp with time zone,
	"mailed_at" timestamp with time zone,
	"reminder_queued_at" timestamp with time zone,
	"reminded_at" timestamp with time zone,
	CONSTRAINT "re_registration_application" UNIQUE("application_id"),
	CONSTRAINT "re_registration_student_year" UNIQUE("student_id","academic_year_id"),
	CONSTRAINT "re_registration_stays" CHECK (num_nonnulls("re_registration"."stays_by", "re_registration"."stays_at") in (0, 2)),
	CONSTRAINT "re_registration_stays_note" CHECK ("re_registration"."stays_note" is null or "re_registration"."stays_at" is not null),
	CONSTRAINT "re_registration_answered" CHECK (num_nonnulls("re_registration"."answer", "re_registration"."answered_by", "re_registration"."answered_at") in (0, 3)),
	CONSTRAINT "re_registration_reason" CHECK (("re_registration"."answer" is not distinct from 'not_coming_back') = (coalesce(trim("re_registration"."reason"), '') <> '')),
	CONSTRAINT "re_registration_said_so" CHECK ("re_registration"."said_so" is null or "re_registration"."answer" is not null),
	CONSTRAINT "re_registration_form" CHECK ("re_registration"."answer" is distinct from 're_register' or "re_registration"."application_id" is not null),
	CONSTRAINT "re_registration_pin" CHECK (num_nonnulls("re_registration"."held_pin_lat", "re_registration"."held_pin_lng") in (0, 2)),
	CONSTRAINT "re_registration_pin_range" CHECK ("re_registration"."held_pin_lat" between -90 and 90 and "re_registration"."held_pin_lng" between -180 and 180)
);
--> statement-breakpoint
ALTER TABLE "email_send" DROP CONSTRAINT "email_send_family";--> statement-breakpoint
ALTER TABLE "application" ALTER COLUMN "previous_school" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "application" ALTER COLUMN "completed_class" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "academic_year" ADD COLUMN "rereg_opens" date;--> statement-breakpoint
ALTER TABLE "academic_year" ADD COLUMN "rereg_closes" date;--> statement-breakpoint
ALTER TABLE "academic_year" ADD COLUMN "rereg_opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "application" ADD COLUMN "student_id" uuid;--> statement-breakpoint
ALTER TABLE "re_registration" ADD CONSTRAINT "re_registration_student_id_student_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "re_registration" ADD CONSTRAINT "re_registration_enrolment_id_enrolment_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."enrolment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "re_registration" ADD CONSTRAINT "re_registration_stays_by_user_profile_user_id_fk" FOREIGN KEY ("stays_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "re_registration" ADD CONSTRAINT "re_registration_year_fk" FOREIGN KEY ("academic_year_id","institution_id") REFERENCES "public"."academic_year"("id","institution_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "re_registration" ADD CONSTRAINT "re_registration_application_fk" FOREIGN KEY ("application_id","institution_id","academic_year_id") REFERENCES "public"."application"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "re_registration_enrolment" ON "re_registration" USING btree ("enrolment_id");--> statement-breakpoint
CREATE INDEX "re_registration_mail_queue" ON "re_registration" USING btree ("mail_queued_at") WHERE "re_registration"."mail_queued_at" is not null;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_student_id_student_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "application_open_rereg" ON "application" USING btree ("student_id","academic_year_id") WHERE "application"."status" in ('submitted', 'needs_info');--> statement-breakpoint
ALTER TABLE "academic_year" ADD CONSTRAINT "academic_year_rereg" CHECK (num_nonnulls("academic_year"."rereg_opens", "academic_year"."rereg_closes") in (0, 2) and "academic_year"."rereg_opens" <= "academic_year"."rereg_closes" and ("academic_year"."rereg_opened_at" is null or "academic_year"."rereg_opens" is not null));--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_previous_school" CHECK ("application"."student_id" is not null or num_nonnulls("application"."previous_school", "application"."completed_class") = 2);--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_family" CHECK ("email_send"."family_id" is not null or "email_send"."kind"::text not in ('approved', 'allocated', 'receipt', 'refund', 'cancelled', 'fee_reminder', 'absence', 'leave_answered', 'transport_answered', 'family_invite', 'family_password', 'family_answered', 'month_reminder', 'rereg_open', 'rereg_reminder')) NOT VALID;
--> statement-breakpoint
-- Hand-written from here (keep when this file is generated again).
-- `email_send_family` is NOT VALID again: mails from before stage 4 name no family.
CREATE TRIGGER audit_re_registration AFTER INSERT OR UPDATE OR DELETE ON public.re_registration FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.re_registration ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.re_registration FROM anon, authenticated;
