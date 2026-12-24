ALTER TYPE "public"."document_kind" ADD VALUE 'leaving_certificate';--> statement-breakpoint
ALTER TYPE "public"."document_reason" ADD VALUE 'leaving';--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'leaving_certificate';--> statement-breakpoint
CREATE TABLE "certificate_counter" (
	"institution_id" uuid PRIMARY KEY NOT NULL,
	"last" integer NOT NULL,
	CONSTRAINT "certificate_counter_last_positive" CHECK ("certificate_counter"."last" >= 1)
);
--> statement-breakpoint
ALTER TABLE "family_request" DROP CONSTRAINT "family_request_answered";--> statement-breakpoint
ALTER TABLE "email_send" DROP CONSTRAINT "email_send_subject";--> statement-breakpoint
ALTER TABLE "email_send" DROP CONSTRAINT "email_send_family";--> statement-breakpoint
ALTER TABLE "leave_request" DROP CONSTRAINT "leave_request_answered";--> statement-breakpoint
ALTER TABLE "transport_request" DROP CONSTRAINT "transport_request_answered";--> statement-breakpoint
DROP INDEX "document_enrolment_kind_version";--> statement-breakpoint
ALTER TABLE "academic_year" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "certificate_counter" ADD CONSTRAINT "certificate_counter_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "document_enrolment_kind_version" ON "document" USING btree ("enrolment_id","kind","version") WHERE "document"."kind" not in ('receipt', 'credit_note', 'refund_letter');--> statement-breakpoint
ALTER TABLE "family_request" ADD CONSTRAINT "family_request_answered" CHECK (num_nonnulls("family_request"."outcome", "family_request"."answered_by", "family_request"."answered_at") = any (case when "family_request"."outcome" = 'closed' then array[2, 3] else array[0, 3] end) and ("family_request"."outcome" is null) = ("family_request"."answered_at" is null));--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_subject" CHECK (("email_send"."document_id" is not null) = ("email_send"."kind"::text in ('approved', 'receipt', 'refund', 'cancelled', 'leaving_certificate'))
        and ("email_send"."application_id" is not null) = ("email_send"."kind" in ('form_received', 'needs_info', 'rejected', 'approved'))
        and ("email_send"."enrolment_id" is not null) = ("email_send"."kind"::text in ('approved', 'allocated', 'receipt', 'refund', 'cancelled', 'fee_reminder', 'refund_requested', 'absence', 'leave_answered', 'transport_answered', 'leaving_certificate'))
        and ("email_send"."salary_line_id" is not null) = ("email_send"."kind" = 'salary_slip')
        and ("email_send"."institution_id" is not null) = ("email_send"."kind" = 'staff_expiry'));--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_family" CHECK ("email_send"."family_id" is not null or "email_send"."kind"::text not in ('approved', 'allocated', 'receipt', 'refund', 'cancelled', 'fee_reminder', 'absence', 'leave_answered', 'transport_answered', 'family_invite', 'family_password', 'family_answered', 'month_reminder', 'rereg_open', 'rereg_reminder', 'leaving_certificate')) NOT VALID;--> statement-breakpoint
ALTER TABLE "leave_request" ADD CONSTRAINT "leave_request_answered" CHECK (num_nonnulls("leave_request"."outcome", "leave_request"."answered_by", "leave_request"."answered_at") = any (case when "leave_request"."outcome" = 'closed' then array[2, 3] else array[0, 3] end) and ("leave_request"."outcome" is null) = ("leave_request"."answered_at" is null));--> statement-breakpoint
ALTER TABLE "transport_request" ADD CONSTRAINT "transport_request_answered" CHECK (num_nonnulls("transport_request"."outcome", "transport_request"."answered_by", "transport_request"."answered_at") = any (case when "transport_request"."outcome" = 'closed' then array[2, 3] else array[0, 3] end) and ("transport_request"."outcome" is null) = ("transport_request"."answered_at" is null));
--> statement-breakpoint
-- Hand-written from here (keep when this file is generated again).
-- `email_send_family` is NOT VALID again: mails from before stage 4 name no family.
-- A counter that went down would give two certificates one number.
CREATE FUNCTION public.certificate_counter_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' OR NEW.last < OLD.last OR NEW.institution_id <> OLD.institution_id THEN
    RAISE EXCEPTION 'certificate_counter never goes down';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER certificate_counter_guard BEFORE UPDATE OR DELETE ON public.certificate_counter FOR EACH ROW EXECUTE FUNCTION public.certificate_counter_guard();
--> statement-breakpoint
CREATE TRIGGER certificate_counter_no_truncate BEFORE TRUNCATE ON public.certificate_counter FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.certificate_counter_guard() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER audit_certificate_counter AFTER INSERT OR UPDATE OR DELETE ON public.certificate_counter FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.certificate_counter ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.certificate_counter FROM anon, authenticated;
