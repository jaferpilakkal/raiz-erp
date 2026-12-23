CREATE TYPE "public"."family_link_kind" AS ENUM('invite', 'password');--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'family_invite';--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'family_password';--> statement-breakpoint
CREATE TABLE "family_link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"kind" "family_link_kind" NOT NULL,
	"token_hash" text NOT NULL,
	"until" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "family_link_token_hash" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "family_login" (
	"family_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"invited_at" timestamp with time zone,
	"password_set_at" timestamp with time zone,
	"last_signed_in_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	CONSTRAINT "family_login_user" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "email_send" DROP CONSTRAINT "email_send_subject";--> statement-breakpoint
ALTER TABLE "email_send" ADD COLUMN "family_id" uuid;--> statement-breakpoint
ALTER TABLE "family_link" ADD CONSTRAINT "family_link_family_id_family_login_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family_login"("family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_login" ADD CONSTRAINT "family_login_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_login" ADD CONSTRAINT "family_login_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "family_link_family" ON "family_link" USING btree ("family_id");--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."family"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_send_family_sent" ON "email_send" USING btree ("family_id","sent_at");--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_subject" CHECK (("email_send"."document_id" is not null) = ("email_send"."kind" in ('approved', 'receipt', 'refund', 'cancelled'))
        and ("email_send"."application_id" is not null) = ("email_send"."kind" in ('form_received', 'needs_info', 'rejected', 'approved'))
        and ("email_send"."enrolment_id" is not null) = ("email_send"."kind"::text in ('approved', 'allocated', 'receipt', 'refund', 'cancelled', 'fee_reminder', 'refund_requested', 'absence', 'leave_answered', 'transport_answered'))
        and ("email_send"."salary_line_id" is not null) = ("email_send"."kind" = 'salary_slip')
        and ("email_send"."institution_id" is not null) = ("email_send"."kind" = 'staff_expiry')
        and ("email_send"."family_id" is not null or "email_send"."kind"::text not in ('family_invite', 'family_password')));--> statement-breakpoint
CREATE TRIGGER audit_family_login AFTER INSERT OR UPDATE OR DELETE ON public.family_login FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_family_link AFTER INSERT OR UPDATE OR DELETE ON public.family_link FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.family_login ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.family_link ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The Data API exposes nothing (as every table since M1).
REVOKE ALL ON public.family_login, public.family_link FROM anon, authenticated;
