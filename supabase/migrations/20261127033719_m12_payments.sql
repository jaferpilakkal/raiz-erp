CREATE TYPE "public"."payment_mode" AS ENUM('pos', 'cash', 'nomod', 'account_transfer', 'other');--> statement-breakpoint
CREATE TYPE "public"."print_via" AS ENUM('print', 'download', 'email');--> statement-breakpoint
CREATE TYPE "public"."term_entry_kind" AS ENUM('payment', 'cancellation', 'carry_out', 'carry_in', 'refund');--> statement-breakpoint
CREATE TABLE "document_print" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"via" "print_via" NOT NULL,
	"printed_by" uuid NOT NULL,
	"printed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"institution_id" uuid NOT NULL,
	"academic_year_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"received_on" date NOT NULL,
	"mode" "payment_mode" NOT NULL,
	"reference" text,
	"note" text,
	"receipt_no" text NOT NULL,
	"imported" boolean DEFAULT false NOT NULL,
	"before_vat_fils" integer,
	"vat_fils" integer,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancel_reason" text,
	"credit_note_no" text,
	CONSTRAINT "payment_receipt_no_unique" UNIQUE("receipt_no"),
	CONSTRAINT "payment_credit_note_no_unique" UNIQUE("credit_note_no"),
	CONSTRAINT "payment_amount" CHECK ("payment"."amount" > 0 and "payment"."amount" <= 9999999),
	CONSTRAINT "payment_received_on" CHECK ("payment"."received_on" <= ("payment"."created_at" at time zone 'Asia/Dubai')::date),
	CONSTRAINT "payment_reference" CHECK ("payment"."mode" = 'cash' or "payment"."imported" or nullif(trim("payment"."reference"), '') is not null),
	CONSTRAINT "payment_note" CHECK ("payment"."mode" <> 'other' or nullif(trim("payment"."note"), '') is not null),
	CONSTRAINT "payment_vat" CHECK (("payment"."imported" and "payment"."before_vat_fils" is null and "payment"."vat_fils" is null)
        or (not "payment"."imported" and "payment"."before_vat_fils" is not null and "payment"."vat_fils" is not null
          and "payment"."before_vat_fils" + "payment"."vat_fils" = "payment"."amount" * 100)),
	CONSTRAINT "payment_cancelled_together" CHECK (("payment"."cancelled_at" is null and "payment"."cancelled_by" is null and "payment"."cancel_reason" is null and "payment"."credit_note_no" is null)
        or ("payment"."cancelled_at" is not null and "payment"."cancelled_by" is not null and "payment"."cancel_reason" is not null and "payment"."credit_note_no" is not null))
);
--> statement-breakpoint
CREATE TABLE "term_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"term" smallint NOT NULL,
	"amount" integer NOT NULL,
	"kind" "term_entry_kind" NOT NULL,
	"payment_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "term_entry_term" CHECK ("term_entry"."term" between 1 and 3),
	CONSTRAINT "term_entry_amount" CHECK ("term_entry"."amount" <> 0),
	CONSTRAINT "term_entry_payment" CHECK ("term_entry"."kind" not in ('payment', 'cancellation') or "term_entry"."payment_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "document" DROP CONSTRAINT "document_enrolment_kind_version";--> statement-breakpoint
ALTER TABLE "document" ADD COLUMN "payment_id" uuid;--> statement-breakpoint
ALTER TABLE "enrolment" ADD CONSTRAINT "enrolment_id_institution_year" UNIQUE("id","institution_id","academic_year_id");--> statement-breakpoint
ALTER TABLE "document_print" ADD CONSTRAINT "document_print_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_print" ADD CONSTRAINT "document_print_printed_by_user_profile_user_id_fk" FOREIGN KEY ("printed_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_created_by_user_profile_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_cancelled_by_user_profile_user_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_enrolment_fk" FOREIGN KEY ("enrolment_id","institution_id","academic_year_id") REFERENCES "public"."enrolment"("id","institution_id","academic_year_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "term_entry" ADD CONSTRAINT "term_entry_enrolment_id_enrolment_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."enrolment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "term_entry" ADD CONSTRAINT "term_entry_payment_id_payment_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "term_entry" ADD CONSTRAINT "term_entry_created_by_user_profile_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profile"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "term_entry_enrolment_term" ON "term_entry" USING btree ("enrolment_id","term");--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_payment_id_payment_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "document_enrolment_kind_version" ON "document" USING btree ("enrolment_id","kind","version") WHERE "document"."kind" in ('admission_letter', 'id_card', 'ot_card');--> statement-breakpoint
CREATE UNIQUE INDEX "document_payment_kind" ON "document" USING btree ("payment_id","kind") WHERE "document"."payment_id" is not null;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_receipt_payment" CHECK ("document"."kind" <> 'receipt' or "document"."payment_id" is not null);
--> statement-breakpoint
-- M12 (ADR-026): money records never change. A payment is kept; the only change allowed is setting the four
-- cancellation columns, once, with every other column as it was. Term entries and prints are insert-only.
CREATE OR REPLACE FUNCTION public.payment_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'payments are kept: a correction is a new row'; END IF;
  IF OLD.cancelled_at IS NOT NULL
    OR (to_jsonb(NEW) - 'cancelled_at' - 'cancelled_by' - 'cancel_reason' - 'credit_note_no')
       IS DISTINCT FROM (to_jsonb(OLD) - 'cancelled_at' - 'cancelled_by' - 'cancel_reason' - 'credit_note_no')
  THEN RAISE EXCEPTION 'payments are kept: only a first cancellation may be recorded'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.money_row_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN RAISE EXCEPTION '% rows are kept: a correction is a new row', TG_TABLE_NAME; END $$;
--> statement-breakpoint
CREATE TRIGGER payment_guard BEFORE UPDATE OR DELETE ON public.payment FOR EACH ROW EXECUTE FUNCTION public.payment_guard();
--> statement-breakpoint
CREATE TRIGGER term_entry_no_change BEFORE UPDATE OR DELETE ON public.term_entry FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
CREATE TRIGGER document_print_no_change BEFORE UPDATE OR DELETE ON public.document_print FOR EACH ROW EXECUTE FUNCTION public.money_row_immutable();
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.payment_guard() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.money_row_immutable() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER audit_payment AFTER INSERT OR UPDATE OR DELETE ON public.payment FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_term_entry AFTER INSERT OR UPDATE OR DELETE ON public.term_entry FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_document_print AFTER INSERT OR UPDATE OR DELETE ON public.document_print FOR EACH ROW EXECUTE FUNCTION public.audit_row();
--> statement-breakpoint
ALTER TABLE public.payment ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.term_entry ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.document_print ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.payment, public.term_entry, public.document_print FROM anon, authenticated;
