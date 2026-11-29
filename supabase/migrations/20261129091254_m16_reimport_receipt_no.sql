ALTER TABLE "payment" DROP CONSTRAINT "payment_receipt_no_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "payment_receipt_no_unique" ON "payment" USING btree ("receipt_no") WHERE not ("payment"."imported" and "payment"."cancelled_at" is not null);--> statement-breakpoint
CREATE INDEX "payment_cancelled_imported_receipt_no" ON "payment" USING btree ("receipt_no") WHERE "payment"."imported" and "payment"."cancelled_at" is not null;
--> statement-breakpoint
-- A receipt of ours never takes a number already used, even by a cancelled imported payment, which the unique index
-- leaves out so the corrected sheet row can come in again (M16 Q8 A). Every other use is caught by that index.
CREATE OR REPLACE FUNCTION public.payment_own_receipt_no() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.payment WHERE receipt_no = NEW.receipt_no AND imported AND cancelled_at IS NOT NULL) THEN
    RAISE EXCEPTION 'receipt number % is already used', NEW.receipt_no
      USING ERRCODE = 'unique_violation', CONSTRAINT = 'payment_receipt_no_unique';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.payment_own_receipt_no() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER payment_own_receipt_no BEFORE INSERT ON public.payment FOR EACH ROW WHEN (NOT NEW.imported)
  EXECUTE FUNCTION public.payment_own_receipt_no();
