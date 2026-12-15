ALTER TYPE "public"."email_kind" ADD VALUE 'salary_slip';--> statement-breakpoint
ALTER TYPE "public"."email_kind" ADD VALUE 'staff_expiry';--> statement-breakpoint
CREATE TABLE "bell_read" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"read_to" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_expiry_mail" (
	"staff_id" uuid NOT NULL,
	"paper" text NOT NULL,
	"ends_on" date NOT NULL,
	"step" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_expiry_mail_staff_id_paper_ends_on_step_pk" PRIMARY KEY("staff_id","paper","ends_on","step"),
	CONSTRAINT "staff_expiry_mail_step" CHECK ("staff_expiry_mail"."step" in ('60', '30', 'expired'))
);
--> statement-breakpoint
ALTER TABLE "email_send" DROP CONSTRAINT "email_send_subject";--> statement-breakpoint
ALTER TABLE "email_send" ADD COLUMN "salary_line_id" uuid;--> statement-breakpoint
ALTER TABLE "email_send" ADD COLUMN "institution_id" uuid;--> statement-breakpoint
ALTER TABLE "salary_advance" ADD COLUMN "added_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "salary_advance" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bell_read" ADD CONSTRAINT "bell_read_user_id_user_profile_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profile"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_expiry_mail" ADD CONSTRAINT "staff_expiry_mail_staff_id_staff_member_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_salary_line_id_salary_line_id_fk" FOREIGN KEY ("salary_line_id") REFERENCES "public"."salary_line"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_institution_id_institution_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_send" ADD CONSTRAINT "email_send_subject" CHECK (num_nonnulls("email_send"."document_id", "email_send"."application_id", "email_send"."enrolment_id", "email_send"."salary_line_id", "email_send"."institution_id") > 0);--> statement-breakpoint
CREATE TRIGGER audit_bell_read AFTER INSERT OR UPDATE OR DELETE ON public.bell_read FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.bell_read ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER audit_staff_expiry_mail AFTER INSERT OR UPDATE OR DELETE ON public.staff_expiry_mail FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.staff_expiry_mail ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.bell_read, public.staff_expiry_mail FROM anon, authenticated;
