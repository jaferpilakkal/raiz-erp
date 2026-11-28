CREATE TABLE "refund" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"term" smallint NOT NULL,
	"amount" integer NOT NULL,
	"refunded_on" date NOT NULL,
	"mode" "payment_mode" NOT NULL,
	"reference" text,
	"reason" text NOT NULL,
	"credit_note_no" text NOT NULL,
	"before_vat_fils" integer NOT NULL,
	"vat_fils" integer NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refund_credit_note_no_unique" UNIQUE("credit_note_no"),
	CONSTRAINT "refund_id_enrolment" UNIQUE("id","enrolment_id"),
	CONSTRAINT "refund_term" CHECK ("refund"."term" between 1 and 3),
	CONSTRAINT "refund_amount" CHECK ("refund"."amount" > 0 and "refund"."amount" <= 9999999),
	CONSTRAINT "refund_reference" CHECK ("refund"."mode" = 'cash' or nullif(trim("refund"."reference"), '') is not null),
	CONSTRAINT "refund_reason" CHECK (nullif(trim("refund"."reason"), '') is not null),
	CONSTRAINT "refund_vat" CHECK ("refund"."before_vat_fils" + "refund"."vat_fils" = "refund"."amount" * 100)
);
--> statement-breakpoint
ALTER TABLE "term_entry" DROP CONSTRAINT "term_entry_payment";--> statement-breakpoint
ALTER TABLE "document" ADD COLUMN "refund_id" uuid;--> statement-breakpoint
ALTER TABLE "term_entry" ADD COLUMN "refund_id" uuid;--> statement-breakpoint
ALTER TABLE "term_entry" ADD COLUMN "carry_id" uuid;--> statement-breakpoint
ALTER TABLE "refund" ADD CONSTRAINT "refund_created_by_user_profile_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund" ADD CONSTRAINT "refund_enrolment_fk" FOREIGN KEY ("enrolment_id","institution_id","academic_year_id") REFERENCES "public"."enrolment"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_refund_fk" FOREIGN KEY ("refund_id","enrolment_id") REFERENCES "public"."refund"("id","enrolment_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "term_entry" ADD CONSTRAINT "term_entry_refund_fk" FOREIGN KEY ("refund_id","enrolment_id") REFERENCES "public"."refund"("id","enrolment_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "document_refund_kind" ON "document" USING btree ("refund_id","kind") WHERE "document"."refund_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "term_entry_carry_kind" ON "term_entry" USING btree ("carry_id","kind") WHERE "term_entry"."carry_id" is not null;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_refund_letter" CHECK ("document"."kind" <> 'refund_letter' or "document"."refund_id" is not null);--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_credit_note_key" CHECK ("document"."kind" <> 'credit_note' or ("document"."payment_id" is not null) <> ("document"."refund_id" is not null));--> statement-breakpoint
ALTER TABLE "term_entry" ADD CONSTRAINT "term_entry_key" CHECK (("term_entry"."kind" in ('payment', 'cancellation') and "term_entry"."payment_id" is not null and "term_entry"."refund_id" is null and "term_entry"."carry_id" is null)
        or ("term_entry"."kind" = 'refund' and "term_entry"."refund_id" is not null and "term_entry"."payment_id" is null and "term_entry"."carry_id" is null)
        or ("term_entry"."kind" in ('carry_out', 'carry_in') and "term_entry"."carry_id" is not null and "term_entry"."payment_id" is null and "term_entry"."refund_id" is null));
--> statement-breakpoint
-- A refund is insert-only like the other money rows (ADR-026): a correction is a new row. money_row_immutable and
-- money_no_truncate come from M12.
CREATE TRIGGER refund_no_change BEFORE UPDATE OR DELETE ON public.refund FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER refund_no_truncate BEFORE TRUNCATE ON public.refund FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_refund AFTER INSERT OR UPDATE OR DELETE ON public.refund FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.refund ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.refund FROM anon, authenticated;
