CREATE TYPE "public"."leave_request_outcome" AS ENUM('approved', 'rejected', 'closed', 'taken_back');--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'absence';--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'leave_answered';--> statement-breakpoint
CREATE TABLE "leave_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"half_day" boolean DEFAULT false NOT NULL,
	"reason" text NOT NULL,
	"path" text,
	"file_name" text,
	"asked_by" uuid NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"outcome" "leave_request_outcome",
	"answer_reason" text,
	"answered_by" uuid,
	"answered_at" timestamp with time zone,
	CONSTRAINT "leave_request_id_enrolment" UNIQUE("id","enrolment_id"),
	CONSTRAINT "leave_request_dates" CHECK ("leave_request"."from_date" <= "leave_request"."to_date"),
	CONSTRAINT "leave_request_half" CHECK (not "leave_request"."half_day" or "leave_request"."from_date" = "leave_request"."to_date"),
	CONSTRAINT "leave_request_reason" CHECK (trim("leave_request"."reason") <> ''),
	CONSTRAINT "leave_request_path" CHECK ("leave_request"."path" like "leave_request"."institution_id"::text || '/%' and "leave_request"."path" ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg)$'),
	CONSTRAINT "leave_request_file" CHECK (("leave_request"."path" is null) = ("leave_request"."file_name" is null)),
	CONSTRAINT "leave_request_answered" CHECK (num_nonnulls("leave_request"."outcome", "leave_request"."answered_by", "leave_request"."answered_at") in (0, 3)),
	CONSTRAINT "leave_request_answer_reason" CHECK (("leave_request"."outcome" is not distinct from 'rejected') = (coalesce(trim("leave_request"."answer_reason"), '') <> ''))
);
--> statement-breakpoint
CREATE TABLE "student_absence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"day" date NOT NULL,
	"half_day" boolean DEFAULT false NOT NULL,
	"reason" text,
	"request_id" uuid,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "student_absence_weekday" CHECK (extract(isodow from "student_absence"."day") < 6),
	CONSTRAINT "student_absence_reason" CHECK (trim("student_absence"."reason") <> ''),
	CONSTRAINT "student_absence_removed" CHECK (("student_absence"."removed_at" is null) = ("student_absence"."removed_by" is null))
);
--> statement-breakpoint
ALTER TABLE "email_send" DROP CONSTRAINT "email_send_subject";--> statement-breakpoint
ALTER TABLE "leave_request" ADD CONSTRAINT "leave_request_enrolment_fk" FOREIGN KEY ("enrolment_id","institution_id","academic_year_id") REFERENCES "public"."enrolment"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_absence" ADD CONSTRAINT "student_absence_enrolment_fk" FOREIGN KEY ("enrolment_id","institution_id","academic_year_id") REFERENCES "public"."enrolment"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_absence" ADD CONSTRAINT "student_absence_request_fk" FOREIGN KEY ("request_id","enrolment_id") REFERENCES "public"."leave_request"("id","enrolment_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "leave_request_enrolment" ON "leave_request" USING btree ("enrolment_id","from_date");--> statement-breakpoint
CREATE INDEX "leave_request_waiting" ON "leave_request" USING btree ("institution_id") WHERE "leave_request"."outcome" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "student_absence_live" ON "student_absence" USING btree ("enrolment_id","day") WHERE "student_absence"."removed_at" is null;--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_subject" CHECK (("email_send"."document_id" is not null) = ("email_send"."kind" in ('approved', 'receipt', 'refund', 'cancelled'))
        and ("email_send"."application_id" is not null) = ("email_send"."kind" in ('form_received', 'needs_info', 'rejected', 'approved'))
        and ("email_send"."enrolment_id" is not null) = ("email_send"."kind"::text in ('approved', 'allocated', 'receipt', 'refund', 'cancelled', 'fee_reminder', 'refund_requested', 'absence', 'leave_answered'))
        and ("email_send"."salary_line_id" is not null) = ("email_send"."kind" = 'salary_slip')
        and ("email_send"."institution_id" is not null) = ("email_send"."kind" = 'staff_expiry'));--> statement-breakpoint
-- A request ends once: whoever answers second is refused whatever the code does (decision 7).
CREATE FUNCTION public.leave_request_ended() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN RAISE EXCEPTION 'This leave request has already ended'; END $$;
--> statement-breakpoint
CREATE TRIGGER leave_request_answered_once BEFORE UPDATE ON public.leave_request FOR EACH ROW WHEN (OLD.outcome IS NOT NULL) EXECUTE FUNCTION public.leave_request_ended();
--> statement-breakpoint
-- Neither is ever deleted: a request ends, an absence is removed.
CREATE TRIGGER leave_request_no_delete BEFORE DELETE ON public.leave_request FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER leave_request_no_truncate BEFORE TRUNCATE ON public.leave_request FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER student_absence_no_delete BEFORE DELETE ON public.student_absence FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER student_absence_no_truncate BEFORE TRUNCATE ON public.student_absence FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_leave_request AFTER INSERT OR UPDATE OR DELETE ON public.leave_request FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_student_absence AFTER INSERT OR UPDATE OR DELETE ON public.student_absence FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.leave_request ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.student_absence ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1), and nobody calls the function but its trigger.
REVOKE ALL ON public.leave_request, public.student_absence FROM anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.leave_request_ended() FROM PUBLIC, anon, authenticated;
