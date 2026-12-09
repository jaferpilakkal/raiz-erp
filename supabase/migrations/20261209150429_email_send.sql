CREATE TYPE "public"."email_kind" AS ENUM('form_received', 'needs_info', 'rejected', 'approved', 'allocated', 'receipt', 'refund', 'cancelled', 'fee_reminder', 'refund_requested');--> statement-breakpoint
CREATE TYPE "public"."email_status" AS ENUM('sent', 'failed');--> statement-breakpoint
CREATE TABLE "email_send" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "email_kind" NOT NULL,
	"document_id" uuid,
	"application_id" uuid,
	"enrolment_id" uuid,
	"to_address" text NOT NULL,
	"status" "email_status" NOT NULL,
	"error" text,
	"sent_by" uuid,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_send_subject" CHECK ("email_send"."document_id" is not null or "email_send"."application_id" is not null or "email_send"."enrolment_id" is not null),
	CONSTRAINT "email_send_error" CHECK (("email_send"."status" = 'failed') = ("email_send"."error" is not null))
);
--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_enrolment_id_enrolment_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."enrolment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_send_document_sent" ON "email_send" USING btree ("document_id","sent_at");--> statement-breakpoint
CREATE INDEX "email_send_enrolment_sent" ON "email_send" USING btree ("enrolment_id","sent_at");--> statement-breakpoint
CREATE INDEX "email_send_application_sent" ON "email_send" USING btree ("application_id","sent_at");
--> statement-breakpoint
-- Hand-written from here (the owner's changes of 8 Dec 2026, PR 5). A mail's row is never changed: a new attempt is a
-- new row. It is deleted only with the rejected form it was about, by the retention job's own transaction
-- (app.retention_purge = 'on', as the audit log, m9b_retention): the address is the parent's personal data.
CREATE FUNCTION public.email_send_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.retention_purge', true) = 'on'
     AND OLD.application_id IS NOT NULL AND OLD.document_id IS NULL AND OLD.enrolment_id IS NULL THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'email_send rows are kept: a new attempt is a new row';
END $$;
--> statement-breakpoint
CREATE TRIGGER email_send_no_change BEFORE UPDATE OR DELETE ON public.email_send FOR EACH ROW EXECUTE FUNCTION public.email_send_immutable();
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.email_send_immutable() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER audit_email_send AFTER INSERT OR UPDATE OR DELETE ON public.email_send FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.email_send ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.email_send FROM anon, authenticated;
--> statement-breakpoint
-- The audit copies of a purged form's mails go with it: the retention job may delete them as it deletes the form's
-- own. The body is m9b_retention's with 'email_send' added; the search_path is the one set on 30 Nov 2026.
CREATE OR REPLACE FUNCTION public.change_log_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.retention_purge', true) = 'on'
     AND OLD.table_name IN ('application', 'fee_plan', 'fee_plan_line', 'discount', 'email_send') THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'change_log is append-only';
END $$;
