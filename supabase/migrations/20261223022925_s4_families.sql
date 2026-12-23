CREATE TYPE "public"."family_request_about" AS ENUM('contacts', 'health');--> statement-breakpoint
CREATE TYPE "public"."family_request_outcome" AS ENUM('answered', 'declined', 'taken_back', 'closed');--> statement-breakpoint
ALTER TYPE "public"."unlock_record" ADD VALUE 'family';--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'family_answered';--> statement-breakpoint
CREATE TABLE "family_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"student_id" uuid,
	"about" "family_request_about" NOT NULL,
	"ask" text NOT NULL,
	"asked_by" uuid NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"outcome" "family_request_outcome",
	"answer_reason" text,
	"answered_by" uuid,
	"answered_at" timestamp with time zone,
	CONSTRAINT "family_request_child" CHECK (("family_request"."about" = 'health') = ("family_request"."student_id" is not null)),
	CONSTRAINT "family_request_ask" CHECK (trim("family_request"."ask") <> '' and char_length("family_request"."ask") <= 1000),
	CONSTRAINT "family_request_answered" CHECK (num_nonnulls("family_request"."outcome", "family_request"."answered_by", "family_request"."answered_at") in (0, 3)),
	CONSTRAINT "family_request_answer_reason" CHECK (("family_request"."outcome" is not distinct from 'declined') = (coalesce(trim("family_request"."answer_reason"), '') <> ''))
);
--> statement-breakpoint
ALTER TABLE "email_send" DROP CONSTRAINT "email_send_subject";--> statement-breakpoint
ALTER TABLE "family_login" ADD COLUMN "invite_queued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "family_request" ADD CONSTRAINT "family_request_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_request" ADD CONSTRAINT "family_request_student_id_student_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."student"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "family_request_contacts_waiting" ON "family_request" USING btree ("family_id") WHERE "family_request"."outcome" is null and "family_request"."about" = 'contacts';--> statement-breakpoint
CREATE UNIQUE INDEX "family_request_health_waiting" ON "family_request" USING btree ("student_id") WHERE "family_request"."outcome" is null and "family_request"."about" = 'health';--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_family" CHECK ("email_send"."family_id" is not null or "email_send"."kind"::text not in ('approved', 'allocated', 'receipt', 'refund', 'cancelled', 'fee_reminder', 'absence', 'leave_answered', 'transport_answered', 'family_invite', 'family_password', 'family_answered')) NOT VALID;--> statement-breakpoint
-- NOT VALID (hand-written): mails from before stage 4 name no family and stay as they are; every new row must.
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_subject" CHECK (("email_send"."document_id" is not null) = ("email_send"."kind" in ('approved', 'receipt', 'refund', 'cancelled'))
        and ("email_send"."application_id" is not null) = ("email_send"."kind" in ('form_received', 'needs_info', 'rejected', 'approved'))
        and ("email_send"."enrolment_id" is not null) = ("email_send"."kind"::text in ('approved', 'allocated', 'receipt', 'refund', 'cancelled', 'fee_reminder', 'refund_requested', 'absence', 'leave_answered', 'transport_answered'))
        and ("email_send"."salary_line_id" is not null) = ("email_send"."kind" = 'salary_slip')
        and ("email_send"."institution_id" is not null) = ("email_send"."kind" = 'staff_expiry'));--> statement-breakpoint
-- A request is ended once and never deleted (P11), as a transport request.
CREATE FUNCTION public.family_request_ended() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN RAISE EXCEPTION 'family_request: this request has already been answered'; END $$;
--> statement-breakpoint
CREATE TRIGGER family_request_answered_once BEFORE UPDATE ON public.family_request FOR EACH ROW WHEN (OLD.outcome IS NOT NULL) EXECUTE FUNCTION public.family_request_ended();
--> statement-breakpoint
CREATE TRIGGER family_request_no_delete BEFORE DELETE ON public.family_request FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER family_request_no_truncate BEFORE TRUNCATE ON public.family_request FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_family_request AFTER INSERT OR UPDATE OR DELETE ON public.family_request FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.family_request ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.family_request FROM anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.family_request_ended() FROM PUBLIC, anon, authenticated;
