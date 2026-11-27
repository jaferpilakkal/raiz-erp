ALTER TABLE "document" DROP CONSTRAINT "document_payment_id_payment_id_fk";
--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_payment_fk" FOREIGN KEY ("payment_id","enrolment_id") REFERENCES "public"."payment"("id","enrolment_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Money rows are never truncated, and a payment is never inserted already cancelled (ADR-026): its cancellation is a
-- later, audited change that also writes the credit note.
CREATE OR REPLACE FUNCTION public.money_no_truncate() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN RAISE EXCEPTION '% rows are kept: a correction is a new row', TG_TABLE_NAME; END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.payment_insert_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'a payment is recorded first and cancelled later, never inserted cancelled'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER payment_no_truncate BEFORE TRUNCATE ON public.payment FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER term_entry_no_truncate BEFORE TRUNCATE ON public.term_entry FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER document_print_no_truncate BEFORE TRUNCATE ON public.document_print FOR EACH STATEMENT EXECUTE FUNCTION public.money_no_truncate();
--> statement-breakpoint
CREATE TRIGGER payment_insert_guard BEFORE INSERT ON public.payment FOR EACH ROW EXECUTE FUNCTION public.payment_insert_guard();
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.money_no_truncate() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.payment_insert_guard() FROM PUBLIC, anon, authenticated;
